import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { UserRole } from '../auth/enums/user-role.enum';
import { AuthUser } from '../auth/interfaces/auth-user.interface';
import { assertSameStoreReplay } from '../common/assert-same-store-replay';
import { resolveListPagination } from '../common/list-pagination';
import { isUniqueConstraintError } from '../database/is-unique-constraint-error';
import { InventoryBalancesService } from '../inventory-balances/inventory-balances.service';
import { StoresService } from '../stores/stores.service';
import { CreateInventoryAdjustmentDto } from './dto/create-inventory-adjustment.dto';
import { ListInventoryAdjustmentsQueryDto } from './dto/list-inventory-adjustments-query.dto';
import { InventoryAdjustment } from './entities/inventory-adjustment.entity';

@Injectable()
export class InventoryAdjustmentsService {
  constructor(
    @InjectRepository(InventoryAdjustment)
    private readonly adjustmentRepository: Repository<InventoryAdjustment>,
    private readonly storesService: StoresService,
    private readonly inventoryBalancesService: InventoryBalancesService,
  ) {}

  async create(
    dto: CreateInventoryAdjustmentDto,
    authUser: AuthUser,
  ): Promise<InventoryAdjustment> {
    if (authUser.role !== UserRole.ADMIN) {
      throw new ForbiddenException('Only admin accounts can adjust inventory.');
    }

    await this.storesService.findById(dto.storeId);
    const existing = await this.adjustmentRepository.findOne({
      where: { clientAdjustmentId: dto.clientAdjustmentId },
      relations: { store: true },
    });
    if (existing) {
      return assertSameStoreReplay(existing, dto.storeId);
    }

    try {
      const saved = await this.inventoryBalancesService.runInTransaction(
        async (manager) => {
          const adjustmentRepository = manager.getRepository(InventoryAdjustment);
          const record = adjustmentRepository.create({
            clientAdjustmentId: dto.clientAdjustmentId,
            storeId: dto.storeId,
            productClientId: dto.productClientId,
            actualQuantity: dto.actualQuantity,
            adjustedAt: new Date(dto.adjustedAt),
            syncedAt: dto.syncedAt ? new Date(dto.syncedAt) : new Date(),
          });
          const savedRecord = await adjustmentRepository.save(record);
          await this.inventoryBalancesService.setAbsoluteQuantity(
            manager,
            savedRecord.storeId,
            savedRecord.productClientId,
            savedRecord.actualQuantity,
          );
          return savedRecord;
        },
      );
      return this.findById(saved.id);
    } catch (error: unknown) {
      if (isUniqueConstraintError(error)) {
        return assertSameStoreReplay(await this.findByClientAdjustmentId(dto.clientAdjustmentId), dto.storeId);
      }
      throw error;
    }
  }

  async findAll(
    query: ListInventoryAdjustmentsQueryDto,
    authUser: AuthUser,
  ): Promise<InventoryAdjustment[]> {
    const storeId = this.resolveStoreForRead(query.storeId, authUser);
    const qb = this.adjustmentRepository
      .createQueryBuilder('adjustment')
      .leftJoinAndSelect('adjustment.store', 'store')
      .orderBy('adjustment.adjustedAt', 'DESC')
      .addOrderBy('adjustment.createdAt', 'DESC')
      .addOrderBy('adjustment.id', 'DESC');

    if (storeId) {
      qb.andWhere('adjustment.storeId = :storeId', { storeId });
    }

    const { limit, offset } = resolveListPagination(query);
    qb.skip(offset);
    qb.take(limit);

    return qb.getMany();
  }

  private async findById(id: string): Promise<InventoryAdjustment> {
    const record = await this.adjustmentRepository.findOne({
      where: { id },
      relations: { store: true },
    });
    if (!record) {
      throw new NotFoundException(`Inventory adjustment ${id} was not found.`);
    }
    return record;
  }

  private async findByClientAdjustmentId(
    clientAdjustmentId: string,
  ): Promise<InventoryAdjustment> {
    const record = await this.adjustmentRepository.findOne({
      where: { clientAdjustmentId },
      relations: { store: true },
    });
    if (!record) {
      throw new NotFoundException(
        `Inventory adjustment ${clientAdjustmentId} was not found.`,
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
          'Cashier can only view inventory for assigned store.',
        );
      }
      return authUser.storeId;
    }
    return requestedStoreId;
  }

}
