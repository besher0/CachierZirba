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

@Entity('purchases')
@Unique('UQ_client_purchase_id', ['clientPurchaseId'])
@Index('IDX_purchases_store_date_created', ['storeId', 'purchaseDate', 'createdAt'])
export class Purchase {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'varchar', length: 100 })
  clientPurchaseId: string;

  @Column({ type: 'uuid' })
  storeId: string;

  @ManyToOne(() => Store, (store) => store.purchases, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'storeId' })
  store: Store;

  @Column({ type: 'varchar', length: 120 })
  productName: string;

  @Column({ type: 'varchar', length: 100, nullable: true })
  productClientId: string | null;

  @Column({ type: 'real' })
  quantity: number;

  @Column({ type: 'numeric', precision: 15, scale: 2, transformer: moneyTransformer })
  unitCost: number;

  @Column({ type: 'numeric', precision: 15, scale: 2, transformer: moneyTransformer })
  totalCost: number;

  @Column({ type: 'varchar', length: 20, default: 'SUPPLY' })
  purchaseKind: 'SUPPLY' | 'TAWASI' | 'PAYMENT' | 'STOCK_ONLY';

  @Column({ type: 'numeric', precision: 15, scale: 2, transformer: moneyTransformer, nullable: true })
  sellPrice: number | null;

  @Column({ type: 'numeric', precision: 15, scale: 2, transformer: moneyTransformer, default: 0 })
  paymentAmount: number;

  @Column({ type: 'varchar', length: 10 })
  purchaseDate: string;

  @Column({ type: 'text', nullable: true })
  note: string | null;

  @Column()
  syncedAt: Date;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
