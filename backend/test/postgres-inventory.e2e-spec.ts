import { DataSource } from 'typeorm';
import { ExactMoneyColumns1799000000000, MONEY_COLUMNS } from '../src/database/migrations/1799000000000-ExactMoneyColumns';
import { PurchaseProductIdentity1799100000000 } from '../src/database/migrations/1799100000000-PurchaseProductIdentity';
import { UserRole } from '../src/auth/enums/user-role.enum';
import { AuthUser } from '../src/auth/interfaces/auth-user.interface';
import { createTypeOrmOptions } from '../src/database/typeorm.config';
import { InventoryBalance } from '../src/inventory-balances/entities/inventory-balance.entity';
import { InventorySettlementSnapshot } from '../src/inventory-balances/entities/inventory-settlement-snapshot.entity';
import { InventoryBalancesService } from '../src/inventory-balances/inventory-balances.service';
import { Product } from '../src/products/entities/product.entity';
import { Purchase } from '../src/purchases/entities/purchase.entity';
import { PurchasesService } from '../src/purchases/purchases.service';
import { Store } from '../src/stores/entities/store.entity';
import { Order } from '../src/orders/entities/order.entity';
import { OrdersService } from '../src/orders/orders.service';
import { StoresService } from '../src/stores/stores.service';

const testUrl = process.env.ZIRBA_TEST_POSTGRES_URL;
const postgresDescribe = testUrl ? describe : describe.skip;

postgresDescribe('PostgreSQL purchase inventory concurrency', () => {
  let db: DataSource;
  let service: PurchasesService;
  let orders: OrdersService;
  let storeId: string;
  const admin: AuthUser = {
    id: 'test-admin', username: 'test-admin', displayName: 'Test',
    role: UserRole.ADMIN, storeId: null,
  };

  beforeAll(async () => {
    const url = new URL(testUrl!);
    // This suite creates its own schema. Never accept a remote or production DB.
    if (!['localhost', '127.0.0.1'].includes(url.hostname) ||
        url.pathname !== '/zirba_ci' || process.env.NODE_ENV !== 'test') {
      throw new Error('Postgres integration tests require the local zirba_ci test database.');
    }
    db = new DataSource({
      type: 'postgres',
      url: testUrl,
      ssl: false,
      entities: createTypeOrmOptions({ migrations: [], synchronize: false }).entities,
      synchronize: true,
      dropSchema: true,
      migrationsRun: false,
    });
    await db.initialize();
    // Simulate the prior column definitions, then exercise the real migration SQL
    // against this disposable schema, not just TypeORM synchronize.
    for (const [table, columns] of Object.entries(MONEY_COLUMNS)) {
      for (const column of columns) {
        await db.query(`ALTER TABLE "${table}" ALTER COLUMN "${column}" TYPE real USING "${column}"::real`);
      }
    }
    await db.query('ALTER TABLE "purchases" DROP COLUMN "productClientId"');
    // Preserve the actual stored legacy value, rather than inventing lost cents.
    await db.getRepository(Product).save({
      clientProductId: 'legacy-money', name: 'Legacy price', unitType: 'KG',
      price: 12345.67, costPrice: 0.1, syncedAt: new Date(),
    });
    const [legacy] = await db.query(`SELECT round("price"::text::numeric, 2)::text AS price
      FROM "products" WHERE "clientProductId" = 'legacy-money'`);
    const runner = db.createQueryRunner();
    await runner.connect();
    await runner.startTransaction();
    try {
      await new ExactMoneyColumns1799000000000().up(runner);
      await new PurchaseProductIdentity1799100000000().up(runner);
      await runner.commitTransaction();
    } catch (error) {
      await runner.rollbackTransaction();
      throw error;
    } finally {
      await runner.release();
    }
    const migrated = await db.getRepository(Product).findOneByOrFail({ clientProductId: 'legacy-money' });
    expect(migrated.price).toBe(Number(legacy.price));
    await db.getRepository(Product).delete({ clientProductId: 'legacy-money' });
    const storeRepository = db.getRepository(Store);
    const store = await storeRepository.save({
      name: 'CI store', code: 'CI_STORE', isActive: true, cashCarryAmount: 0,
    });
    storeId = store.id;
    await db.getRepository(Product).save({
      clientProductId: 'ci-product', name: 'CI Product', unitType: 'KG',
      price: 10, costPrice: 5, syncedAt: new Date(),
    });
    const balances = new InventoryBalancesService(
      db, db.getRepository(InventoryBalance), db.getRepository(InventorySettlementSnapshot),
    );
    service = new PurchasesService(
      db.getRepository(Purchase), new StoresService(storeRepository), balances,
    );
    orders = new OrdersService(db.getRepository(Order), new StoresService(storeRepository), balances);
  }, 30000);

  afterAll(async () => {
    if (db?.isInitialized) await db.destroy();
  });

  async function balance(): Promise<number> {
    const row = await db.getRepository(InventoryBalance).findOneByOrFail({
      storeId, productClientId: 'ci-product',
    });
    return Number(row.quantity);
  }

  it('uses the committed previous quantity during concurrent edits and removes stock exactly once', async () => {
    const id = 'ci-purchase';
    await service.create({
      clientPurchaseId: id, storeId, productName: 'CI Product', quantity: 5,
      unitCost: 5, totalCost: 25, purchaseDate: '2026-08-27',
    }, admin);
    expect(await balance()).toBe(5);

    await Promise.all([
      service.update(id, { quantity: 7, totalCost: 35 }, admin),
      service.update(id, { quantity: 9, totalCost: 45 }, admin),
    ]);
    const final = await db.getRepository(Purchase).findOneByOrFail({ clientPurchaseId: id });
    expect([7, 9]).toContain(final.quantity);
    expect(await balance()).toBe(final.quantity);

    const results = await Promise.allSettled([
      service.remove(id, admin),
      service.remove(id, admin),
    ]);
    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
    expect(await db.getRepository(Purchase).countBy({ clientPurchaseId: id })).toBe(0);
    expect(await balance()).toBe(0);
  }, 30000);

  it('checks exact order presence after a direct PostgreSQL delete without changing inventory', async () => {
    const clientOrderId = 'pg-reconcile-order';
    const payload = {
      clientOrderId, storeId, subtotal: 10, total: 10,
      items: [{ productName: 'CI Product', quantity: 1, unitPrice: 10, lineTotal: 10 }],
    };
    await orders.create(payload, admin);
    const before = await balance();
    const query = { storeId, clientOrderIds: [clientOrderId, 'pg-never-uploaded'] };
    expect(await orders.reconcile(query, admin)).toEqual({ storeId, existingIds: [clientOrderId], missingIds: ['pg-never-uploaded'] });
    await db.getRepository(Order).delete({ clientOrderId });
    expect(await orders.reconcile(query, admin)).toEqual({ storeId, existingIds: [], missingIds: query.clientOrderIds });
    expect(await balance()).toBe(before);
  });

  it('persists cents exactly and keeps purchase stock identity across product renames', async () => {
    const id = 'pg-stable-purchase';
    const before = await balance();
    await db.getRepository(Product).save({
      clientProductId: 'pg-duplicate-product', name: 'CI Product', unitType: 'KG',
      price: 123456789.12, costPrice: 0.01, syncedAt: new Date(),
    });
    const product = await db.getRepository(Product).findOneByOrFail({ clientProductId: 'pg-duplicate-product' });
    expect(product.price).toBe(123456789.12);
    expect(product.costPrice).toBe(0.01);
    const purchase = await service.create({
      clientPurchaseId: id, storeId, productName: 'CI Product', productClientId: 'ci-product',
      quantity: 3, unitCost: 12345678.91, totalCost: 37037036.73, purchaseDate: '2026-08-27',
    }, admin);
    expect(purchase.productClientId).toBe('ci-product');
    expect(purchase.totalCost).toBe(37037036.73);
    expect(await balance()).toBe(before + 3);
    await db.getRepository(Product).update({ clientProductId: 'ci-product' }, { name: 'Renamed CI Product' });
    await service.update(id, { quantity: 4, totalCost: 49382715.64 }, admin);
    expect(await balance()).toBe(before + 4);
    await service.remove(id, admin);
    expect(await balance()).toBe(before);
    await db.getRepository(Product).delete({ clientProductId: 'pg-duplicate-product' });
    await db.getRepository(Product).update({ clientProductId: 'ci-product' }, { name: 'CI Product' });
  });

  it('handles a bounded burst of concurrent unique sales and duplicate retries', async () => {
    const before = await balance();
    const prefix = 'pg-burst-';
    const count = 40;
    const payload = (index: number) => ({
      clientOrderId: prefix + index, storeId, subtotal: 10, total: 10,
      items: [{ productName: 'CI Product', quantity: 1, unitPrice: 10, lineTotal: 10 }],
    });
    const started = Date.now();
    for (let offset = 0; offset < count; offset += 10) {
      // Ten independent sales with simultaneous duplicate retries.
      await Promise.all(Array.from({ length: 10 }, (_, n) => offset + n)
        .flatMap(index => [orders.create(payload(index), admin), orders.create(payload(index), admin)]));
    }
    const ids = Array.from({ length: count }, (_, n) => prefix + n);
    const result = await orders.reconcile({ storeId, clientOrderIds: ids }, admin);
    expect(result.existingIds).toHaveLength(count);
    expect(result.missingIds).toEqual([]);
    expect(await balance()).toBeCloseTo(before - count, 3);
    console.info(`CI PostgreSQL burst: ${count * 2} submissions, ${count} unique orders, ${Date.now() - started} ms`);
  }, 30000);
});
