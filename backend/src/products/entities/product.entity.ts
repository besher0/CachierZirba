import { moneyTransformer } from '../../database/money.transformer';
import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
  Unique,
  UpdateDateColumn,
} from 'typeorm';

@Entity('products')
@Unique('UQ_client_product_id', ['clientProductId'])
export class Product {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'varchar', length: 100 })
  clientProductId: string;

  @Column({ type: 'varchar', length: 120 })
  name: string;

  @Column({ type: 'varchar', length: 10 })
  unitType: 'PIECE' | 'KG';

  @Column({ type: 'numeric', precision: 15, scale: 2, transformer: moneyTransformer })
  price: number;

  @Column({ type: 'numeric', precision: 15, scale: 2, transformer: moneyTransformer })
  costPrice: number;

  @Column({ type: 'boolean', default: false })
  excludeFromPurchaseInvoice: boolean;

  @Column()
  syncedAt: Date;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
