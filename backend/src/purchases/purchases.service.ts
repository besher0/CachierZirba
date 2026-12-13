import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, Repository } from 'typeorm';
import { UserRole } from '../auth/enums/user-role.enum';
import { AuthUser } from '../auth/interfaces/auth-user.interface';
import { assertSameStoreReplay } from '../common/assert-same-store-replay';
import { resolveListPagination } from '../common/list-pagination';
import { isUniqueConstraintError } from '../database/is-unique-constraint-error';
import { InventoryBalancesService } from '../inventory-balances/inventory-balances.service';
import { StoresService } from '../stores/stores.service';
import { CreatePurchaseDto } from './dto/create-purchase.dto';
import { ListPurchasesQueryDto } from './dto/list-purchases-query.dto';
import { UpdatePurchaseDto } from './dto/update-purchase.dto';
import { Purchase } from './entities/purchase.entity';

@Injectable()
export class PurchasesService {
  constructor(
    @InjectRepository(Purchase)
    private readonly purchaseRepository: Repository<Purchase>,
    private readonly storesService: StoresService,
    private readonly inventoryBalancesService: InventoryBalancesService,
  ) {}

  async create(dto: CreatePurchaseDto, authUser: AuthUser): Promise<Purchase> {
    const scopedStoreId = this.resolveStoreForWrite(dto.storeId, authUser);
    await this.storesService.findById(scopedStoreId);

    const existing = await this.purchaseRepository.findOne({
      where: { clientPurchaseId: dto.clientPurchaseId },
      relations: { store: true },
    });

    if (existing) {
      return assertSameStoreReplay(existing, scopedStoreId);
    }

    try {
      const saved = await this.inventoryBalancesService.runInTransaction(
        async (manager) => {
          const purchaseRepository = manager.getRepository(Purchase);
          const record = purchaseRepository.create({
            ...dto,
            storeId: scopedStoreId,
            purchaseKind: dto.purchaseKind ?? 'SUPPLY',
            productClientId: dto.productClientId?.trim() || null,
            sellPrice: dto.sellPrice ?? null,
            paymentAmount: dto.paymentAmount ?? 0,
            note: dto.note ?? null,
            syncedAt: dto.syncedAt ? new Date(dto.syncedAt) : new Date(),
          });

          const savedRecord = await purchaseRepository.save(record);
          await this.inventoryBalancesService.applyPurchaseDelta(
            manager,
            savedRecord,
          );
          return savedRecord;
        },
      );
      return this.findById(saved.id);
    } catch (error: unknown) {
      if (isUniqueConstraintError(error)) {
        return assertSameStoreReplay(await this.findByClientPurchaseId(dto.clientPurchaseId), scopedStoreId);
      }

      throw error;
    }
  }

  async update(
    clientPurchaseId: string,
    dto: UpdatePurchaseDto,
    authUser: AuthUser,
  ): Promise<Purchase> {
    return this.inventoryBalancesService.runInTransaction(async (manager) => {
      const repository = manager.getRepository(Purchase);
      const record = await this.findPurchaseForMutation(manager, clientPurchaseId);
      this.assertRecordWritePermission(record, authUser);
      await this.inventoryBalancesService.applyPurchaseDelta(
        manager,
        record,
        -1,
      );

      if (dto.productName !== undefined) {
        record.productName = dto.productName;
      }

      if (dto.productClientId !== undefined) {
        record.productClientId = dto.productClientId?.trim() || null;
      }

      if (dto.quantity !== undefined) {
        record.quantity = dto.quantity;
      }

      if (dto.unitCost !== undefined) {
        record.unitCost = dto.unitCost;
      }

      if (dto.totalCost !== undefined) {
        record.totalCost = dto.totalCost;
      }

      if (dto.purchaseKind !== undefined) {
        record.purchaseKind = dto.purchaseKind;
      }

      if (dto.sellPrice !== undefined) {
        record.sellPrice = dto.sellPrice;
      }

      if (dto.paymentAmount !== undefined) {
        record.paymentAmount = dto.paymentAmount;
      }

      if (dto.purchaseDate !== undefined) {
        record.purchaseDate = dto.purchaseDate;
      }

      if (dto.note !== undefined) {
        record.note = dto.note;
      }

      record.syncedAt = dto.syncedAt ? new Date(dto.syncedAt) : new Date();

      const savedRecord = await repository.save(record);
      await this.inventoryBalancesService.applyPurchaseDelta(
        manager,
        savedRecord,
      );
      return repository.findOneOrFail({
        where: { id: savedRecord.id },
        relations: { store: true },
      });
    });
  }

  async remove(
    clientPurchaseId: string,
    authUser: AuthUser,
  ): Promise<{ deleted: true }> {
    await this.inventoryBalancesService.runInTransaction(async (manager) => {
      const record = await this.findPurchaseForMutation(manager, clientPurchaseId);
      this.assertRecordWritePermission(record, authUser);
      await this.inventoryBalancesService.applyPurchaseDelta(
        manager,
        record,
        -1,
      );
      await manager.getRepository(Purchase).delete({ id: record.id });
    });
    return { deleted: true };
  }

  async findAll(
    query: ListPurchasesQueryDto,
    authUser: AuthUser,
  ): Promise<Purchase[]> {
    const qb = this.purchaseRepository
      .createQueryBuilder('p')
      .leftJoinAndSelect('p.store', 'store')
      .orderBy('p.purchaseDate', 'DESC')
      .addOrderBy('p.createdAt', 'DESC')
      .addOrderBy('p.id', 'DESC');

    const scopedStoreId = this.resolveStoreForRead(query.storeId, authUser);
    if (scopedStoreId) {
      qb.andWhere('p.storeId = :storeId', { storeId: scopedStoreId });
    }

    if (query.from) {
      qb.andWhere('p.purchaseDate >= :fromDate', {
        fromDate: query.from.slice(0, 10),
      });
    }

    if (query.to) {
      qb.andWhere('p.purchaseDate <= :toDate', {
        toDate: query.to.slice(0, 10),
      });
    }

    if (query.product) {
      qb.andWhere('LOWER(p.productName) LIKE LOWER(:product)', {
        product: `%${query.product}%`,
      });
    }

    const { limit, offset } = resolveListPagination(query);
    qb.skip(offset);
    qb.take(limit);

    return qb.getMany();
  }

  private async findPurchaseForMutation(
    manager: EntityManager,
    clientPurchaseId: string,
  ): Promise<Purchase> {
    // Read the latest row under the same transaction that reverses its stock delta.
    // Avoid joining Store in the FOR UPDATE query; PostgreSQL cannot lock the
    // nullable side of an outer join. SQLite has no row-level locks.
    const record = await manager.getRepository(Purchase).findOne({
      where: { clientPurchaseId },
      ...(manager.connection.options.type === 'postgres'
        ? { lock: { mode: 'pessimistic_write' as const } }
        : {}),
    });
    if (!record) {
      throw new NotFoundException(
        `Purchase with clientPurchaseId ${clientPurchaseId} was not found.`,
      );
    }
    return record;
  }

  private async findById(id: string): Promise<Purchase> {
    const record = await this.purchaseRepository.findOne({
      where: { id },
      relations: { store: true },
    });

    if (!record) {
      throw new NotFoundException(`Purchase ${id} was not found.`);
    }

    return record;
  }

  private async findByClientPurchaseId(
    clientPurchaseId: string,
  ): Promise<Purchase> {
    const record = await this.purchaseRepository.findOne({
      where: { clientPurchaseId },
      relations: { store: true },
    });

    if (!record) {
      throw new NotFoundException(
        `Purchase with clientPurchaseId ${clientPurchaseId} was not found.`,
      );
    }

    return record;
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
          'Cashier can only view purchases for assigned store.',
        );
      }

      return authUser.storeId;
    }

    return requestedStoreId;
  }

  private resolveStoreForWrite(
    requestedStoreId: string,
    authUser: AuthUser,
  ): string {
    if (authUser.role === UserRole.ADMIN) {
      return requestedStoreId;
    }

    if (!authUser.storeId) {
      throw new ForbiddenException('Cashier account has no assigned store.');
    }

    if (requestedStoreId !== authUser.storeId) {
      throw new ForbiddenException(
        'Cashier can only manage purchases for assigned store.',
      );
    }

    return authUser.storeId;
  }

  private assertRecordWritePermission(
    record: Purchase,
    authUser: AuthUser,
  ): void {
    if (authUser.role === UserRole.ADMIN) {
      return;
    }

    if (!authUser.storeId || authUser.storeId !== record.storeId) {
      throw new ForbiddenException(
        'Cashier can only manage purchases for assigned store.',
      );
    }
  }
}
