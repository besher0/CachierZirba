import { BadRequestException, ForbiddenException, Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { UserRole } from '../auth/enums/user-role.enum';
import { AuthUser } from '../auth/interfaces/auth-user.interface';
import {
  toBusinessDayEndBoundary,
  toBusinessDayStartBoundary,
} from '../common/business-date-boundaries';
import { assertSameStoreReplay } from '../common/assert-same-store-replay';
import { resolveListPagination } from '../common/list-pagination';
import { isUniqueConstraintError } from '../database/is-unique-constraint-error';
import { InventoryBalancesService } from '../inventory-balances/inventory-balances.service';
import { StoresService } from '../stores/stores.service';
import { CreateOrderDto } from './dto/create-order.dto';
import { ReconcileOrdersDto } from './dto/reconcile-orders.dto';
import { ListOrdersQueryDto } from './dto/list-orders-query.dto';
import { Order } from './entities/order.entity';
import { OrderStatus } from './enums/order-status.enum';
import { PaymentMethod } from './enums/payment-method.enum';
import { checkOrderFinancialConsistency } from './order-financial-consistency';

@Injectable()
export class OrdersService {
  private readonly logger = new Logger(OrdersService.name);
  constructor(
    @InjectRepository(Order)
    private readonly orderRepository: Repository<Order>,
    private readonly storesService: StoresService,
    private readonly inventoryBalancesService: InventoryBalancesService,
  ) {}

  async create(dto: CreateOrderDto, authUser: AuthUser): Promise<Order> {
    const scopedStoreId = this.resolveStoreForWrite(dto.storeId, authUser);
    await this.storesService.findById(scopedStoreId);

    const existing = await this.orderRepository.findOne({
      where: { clientOrderId: dto.clientOrderId },
      relations: { store: true },
    });

    if (existing) {
      return assertSameStoreReplay(existing, scopedStoreId);
    }

    // Observe existing client behavior first; enforcing is an explicit rollout choice.
    if (process.env.ORDER_TOTAL_VALIDATION !== 'off') {
      const issues = checkOrderFinancialConsistency(dto);
      if (issues.length) {
        if (process.env.ORDER_TOTAL_VALIDATION === 'enforce') {
          throw new BadRequestException('Order totals are inconsistent.');
        }
        this.logger.warn('Order financial consistency: ' + issues.join(', '));
      }
    }

    try {
      const saved = await this.inventoryBalancesService.runInTransaction(
        async (manager) => {
          const orderRepository = manager.getRepository(Order);
          const order = orderRepository.create({
            ...dto,
            storeId: scopedStoreId,
            cashierName: dto.cashierName ?? null,
            status: dto.status ?? OrderStatus.COMPLETED,
            paymentMethod: dto.paymentMethod ?? PaymentMethod.CASH,
            discount: dto.discount ?? 0,
            tax: dto.tax ?? 0,
            note: dto.note ?? null,
            orderedAt: dto.orderedAt ? new Date(dto.orderedAt) : new Date(),
            syncedAt: new Date(),
          });

          const savedOrder = await orderRepository.save(order);
          await this.inventoryBalancesService.applyOrderDelta(
            manager,
            savedOrder,
          );
          return savedOrder;
        },
      );
      return this.findById(saved.id);
    } catch (error: unknown) {
      if (isUniqueConstraintError(error)) {
        const existingOrder = await this.findByClientOrderId(dto.clientOrderId);
        return assertSameStoreReplay(existingOrder, scopedStoreId);
      }
      throw error;
    }
  }

  async reconcile(
    dto: ReconcileOrdersDto,
    authUser: AuthUser,
  ): Promise<{ storeId: string; existingIds: string[]; missingIds: string[] }> {
    const storeId = this.resolveStoreForWrite(dto.storeId, authUser);
    await this.storesService.findById(storeId);
    const ids = [...new Set(dto.clientOrderIds)];
    const rows = await this.orderRepository.find({
      select: { clientOrderId: true },
      where: { storeId, clientOrderId: In(ids) },
    });
    const existing = new Set(rows.map((row) => row.clientOrderId));
    return {
      storeId,
      existingIds: ids.filter((id) => existing.has(id)),
      missingIds: ids.filter((id) => !existing.has(id)),
    };
  }

  async findAll(
    query: ListOrdersQueryDto,
    authUser: AuthUser,
  ): Promise<Order[]> {
    const qb = this.orderRepository
      .createQueryBuilder('o')
      .leftJoinAndSelect('o.store', 'store')
      .orderBy('o.orderedAt', 'DESC')
      .addOrderBy('o.id', 'DESC');

    const scopedStoreId = this.resolveStoreForRead(query.storeId, authUser);
    if (scopedStoreId) {
      qb.andWhere('o.storeId = :storeId', { storeId: scopedStoreId });
    }

    if (query.status) {
      qb.andWhere('o.status = :status', { status: query.status });
    }

    const fromValue = toBusinessDayStartBoundary(query.from);
    if (fromValue) {
      qb.andWhere('o.orderedAt >= :from', { from: fromValue });
    }

    const toValue = toBusinessDayEndBoundary(query.to);
    if (toValue) {
      qb.andWhere('o.orderedAt <= :to', { to: toValue });
    }

    const { limit, offset } = resolveListPagination(query);
    qb.skip(offset);
    qb.take(limit);

    return qb.getMany();
  }

  private async findById(id: string): Promise<Order> {
    const order = await this.orderRepository.findOne({
      where: { id },
      relations: { store: true },
    });

    if (!order) {
      throw new Error(`Order ${id} was not found.`);
    }

    return order;
  }

  private async findByClientOrderId(clientOrderId: string): Promise<Order> {
    const order = await this.orderRepository.findOne({
      where: { clientOrderId },
      relations: { store: true },
    });

    if (!order) {
      throw new Error(
        `Order with clientOrderId ${clientOrderId} was not found.`,
      );
    }

    return order;
  }

  private resolveStoreForWrite(
    requestedStoreId: string,
    authUser: AuthUser,
  ): string {
    if (authUser.role === UserRole.CASHIER) {
      if (!authUser.storeId) {
        throw new ForbiddenException('Cashier account has no assigned store.');
      }

      if (requestedStoreId !== authUser.storeId) {
        throw new ForbiddenException(
          'Cashier can only create orders for assigned store.',
        );
      }

      return authUser.storeId;
    }

    return requestedStoreId;
  }

  private resolveStoreForRead(
    requestedStoreId: string | undefined,
    authUser: AuthUser,
  ): string | undefined {
    if (authUser.role === UserRole.CASHIER) {
      if (!authUser.storeId) {
        throw new ForbiddenException('Cashier account has no assigned store.');
      }

      if (requestedStoreId && requestedStoreId !== authUser.storeId) {
        throw new ForbiddenException(
          'Cashier can only view assigned store orders.',
        );
      }

      return authUser.storeId;
    }

    return requestedStoreId;
  }
}
