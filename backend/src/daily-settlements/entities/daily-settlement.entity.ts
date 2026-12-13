import { moneyTransformer } from '../../database/money.transformer';
import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  Unique,
  UpdateDateColumn,
} from 'typeorm';
import { Store } from '../../stores/entities/store.entity';

@Entity('daily_settlements')
@Index('IDX_daily_settlements_store_latest', [
  'storeId',
  'businessDate',
  'syncedAt',
  'createdAt',
])
@Index('IDX_daily_settlements_business_date_store', [
  'businessDate',
  'storeId',
])
@Unique('UQ_client_closure_id', ['clientClosureId'])
@Unique('UQ_store_business_date', ['storeId', 'businessDate'])
export class DailySettlement {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'varchar', length: 100 })
  clientClosureId: string;

  @Column({ type: 'uuid' })
  storeId: string;

  @ManyToOne(() => Store, (store) => store.dailySettlements, {
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'storeId' })
  store: Store;

  @Column({ type: 'varchar', length: 10 })
  businessDate: string;

  @Column({ type: 'numeric', precision: 15, scale: 2, transformer: moneyTransformer })
  cashBoxAmount: number;

  @Column({ type: 'numeric', precision: 15, scale: 2, transformer: moneyTransformer })
  sharesAmount: number;

  @Column({ type: 'numeric', precision: 15, scale: 2, transformer: moneyTransformer, default: 0 })
  actualRemainingAmount: number;

  @Column({ type: 'numeric', precision: 15, scale: 2, transformer: moneyTransformer, default: 0 })
  expectedRevenue: number;

  @Column({ type: 'numeric', precision: 15, scale: 2, transformer: moneyTransformer, default: 0 })
  carryInAmount: number;

  @Column({ type: Date, nullable: true })
  cycleStartedAt: Date | null;

  @Column({ type: 'numeric', precision: 15, scale: 2, transformer: moneyTransformer, nullable: true })
  salesAmount: number | null;

  @Column({ type: 'numeric', precision: 15, scale: 2, transformer: moneyTransformer, nullable: true })
  refundAmount: number | null;

  @Column({ type: 'numeric', precision: 15, scale: 2, transformer: moneyTransformer, nullable: true })
  expensesAmount: number | null;

  @Column({ type: 'numeric', precision: 15, scale: 2, transformer: moneyTransformer, nullable: true })
  purchasesAmount: number | null;

  @Column({ type: 'numeric', precision: 15, scale: 2, transformer: moneyTransformer, nullable: true })
  tawasiAmount: number | null;

  @Column({ type: 'numeric', precision: 15, scale: 2, transformer: moneyTransformer, nullable: true })
  employeeWithdrawalsAmount: number | null;

  @Column({ type: 'integer', nullable: true })
  ordersCount: number | null;

  @Column({ type: 'integer', nullable: true })
  expensesCount: number | null;

  @Column({ type: 'integer', nullable: true })
  purchasesCount: number | null;

  @Column({ type: 'integer', nullable: true })
  withdrawalsCount: number | null;

  @Column({ type: 'numeric', precision: 15, scale: 2, transformer: moneyTransformer, nullable: true })
  paymentsAmount: number | null;

  @Column({ type: 'text', nullable: true })
  note: string | null;

  @Column()
  syncedAt: Date;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
