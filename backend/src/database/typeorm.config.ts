import { TypeOrmModuleOptions } from '@nestjs/typeorm';
import { DataSourceOptions } from 'typeorm';
import { CashboxWithdrawal } from '../admin/entities/cashbox-withdrawal.entity';
import { DailySettlement } from '../daily-settlements/entities/daily-settlement.entity';
import { CreateEmployeeTables1783000000000 } from './migrations/1783000000000-CreateEmployeeTables';
import { CreateInventoryAdjustments1784000000000 } from './migrations/1784000000000-CreateInventoryAdjustments';
import { CorrectPurchaseDatesForDamascus1785000000000 } from './migrations/1785000000000-CorrectPurchaseDatesForDamascus';
import { AddCarryAndSupplyInvoiceFields1786000000000 } from './migrations/1786000000000-AddCarryAndSupplyInvoiceFields';
import { AddQueryIndexes1787000000000 } from './migrations/1787000000000-AddQueryIndexes';
import { Expense } from '../expenses/entities/expense.entity';
import { EmployeeAbsence } from '../employees/entities/employee-absence.entity';
import { EmployeeWithdrawal } from '../employees/entities/employee-withdrawal.entity';
import { Employee } from '../employees/entities/employee.entity';
import { InventoryBalance } from '../inventory-balances/entities/inventory-balance.entity';
import { InventorySettlementSnapshot } from '../inventory-balances/entities/inventory-settlement-snapshot.entity';
import { InventoryAdjustment } from '../inventory-adjustments/entities/inventory-adjustment.entity';
import { InventoryDestruction } from '../inventory-destructions/entities/inventory-destruction.entity';
import { Order } from '../orders/entities/order.entity';
import { Product } from '../products/entities/product.entity';
import { Purchase } from '../purchases/entities/purchase.entity';
import { Store } from '../stores/entities/store.entity';
import { User } from '../users/entities/user.entity';
import { CreateInventoryDestructions1788000000000 } from './migrations/1788000000000-CreateInventoryDestructions';
import { CreateCashboxWithdrawals1789000000000 } from './migrations/1789000000000-CreateCashboxWithdrawals';
import { AddSettlementCycleSnapshots1790000000000 } from './migrations/1790000000000-AddSettlementCycleSnapshots';
import { BackfillSettlementCycleSnapshots1791000000000 } from './migrations/1791000000000-BackfillSettlementCycleSnapshots';
import { AddEmployeePayrollWeekStartDay1792000000000 } from './migrations/1792000000000-AddEmployeePayrollWeekStartDay';
import { AddExpenseSettlementCycleAnchor1793000000000 } from './migrations/1793000000000-AddExpenseSettlementCycleAnchor';
import { AddSettlementArchiveSnapshots1794000000000 } from './migrations/1794000000000-AddSettlementArchiveSnapshots';
import { AddDailySettlementLatestIndex1795000000000 } from './migrations/1795000000000-AddDailySettlementLatestIndex';
import { AddDashboardAggregationIndexes1796000000000 } from './migrations/1796000000000-AddDashboardAggregationIndexes';
import { CreateInventoryBalances1797000000000 } from './migrations/1797000000000-CreateInventoryBalances';
import { RebuildLatestInventorySettlementSnapshots1798000000000 } from './migrations/1798000000000-RebuildLatestInventorySettlementSnapshots';

import { ExactMoneyColumns1799000000000 } from './migrations/1799000000000-ExactMoneyColumns';

import { PurchaseProductIdentity1799100000000 } from './migrations/1799100000000-PurchaseProductIdentity';

type DatabaseConfigOverrides = {
  migrations?: DataSourceOptions['migrations'];
  synchronize?: boolean;
};

const entities = [
  Store,
  Order,
  DailySettlement,
  Expense,
  Purchase,
  Product,
  User,
  Employee,
  EmployeeAbsence,
  EmployeeWithdrawal,
  InventoryAdjustment,
  InventoryDestruction,
  InventoryBalance,
  InventorySettlementSnapshot,
  CashboxWithdrawal,
];

export function createTypeOrmOptions(
  overrides: DatabaseConfigOverrides = {},
): TypeOrmModuleOptions {
  const synchronize = resolveSynchronize(overrides.synchronize);
  const databaseUrl = process.env.DATABASE_URL?.trim();
  const migrations = overrides.migrations;

  if (!databaseUrl && process.env.NODE_ENV === 'production') {
    throw new Error(
      'DATABASE_URL is required in production. Configure PostgreSQL before starting the API.',
    );
  }

  if (databaseUrl) {
    return {
      type: 'postgres',
      url: databaseUrl,
      ssl: {
        rejectUnauthorized: false,
      },
      entities,
      migrations: migrations ?? [
        CreateEmployeeTables1783000000000,
        CreateInventoryAdjustments1784000000000,
        CorrectPurchaseDatesForDamascus1785000000000,
        AddCarryAndSupplyInvoiceFields1786000000000,
        AddQueryIndexes1787000000000,
        CreateInventoryDestructions1788000000000,
        CreateCashboxWithdrawals1789000000000,
        AddSettlementCycleSnapshots1790000000000,
        BackfillSettlementCycleSnapshots1791000000000,
        AddEmployeePayrollWeekStartDay1792000000000,
        AddExpenseSettlementCycleAnchor1793000000000,
        AddSettlementArchiveSnapshots1794000000000,
        AddDailySettlementLatestIndex1795000000000,
        AddDashboardAggregationIndexes1796000000000,
        CreateInventoryBalances1797000000000,
        RebuildLatestInventorySettlementSnapshots1798000000000,
        ExactMoneyColumns1799000000000,
        PurchaseProductIdentity1799100000000,
      ],
      migrationsRun: migrations === undefined,
      synchronize,
    };
  }

  return {
    type: 'better-sqlite3',
    database: process.env.SQLITE_DB_PATH ?? 'zirba.db',
    entities,
    migrations,
    synchronize,
  };
}

function resolveSynchronize(override: boolean | undefined): boolean {
  const isProduction = process.env.NODE_ENV === 'production';
  const envRequestedSynchronize = process.env.TYPEORM_SYNCHRONIZE === 'true';

  if (isProduction && (envRequestedSynchronize || override === true)) {
    throw new Error(
      'TYPEORM_SYNCHRONIZE=true is not allowed in production. Use migrations for schema changes.',
    );
  }

  if (override !== undefined) {
    return override;
  }

  return envRequestedSynchronize;
}
