import { MigrationInterface, QueryRunner } from 'typeorm';

export const MONEY_COLUMNS = {
  "orders": [
    "subtotal",
    "discount",
    "tax",
    "total"
  ],
  "daily_settlements": [
    "cashBoxAmount",
    "sharesAmount",
    "actualRemainingAmount",
    "expectedRevenue",
    "carryInAmount",
    "salesAmount",
    "refundAmount",
    "expensesAmount",
    "purchasesAmount",
    "tawasiAmount",
    "employeeWithdrawalsAmount",
    "paymentsAmount"
  ],
  "cashbox_withdrawals": [
    "amount"
  ],
  "expenses": [
    "amount"
  ],
  "employees": [
    "weeklySalary"
  ],
  "employee_withdrawals": [
    "amount"
  ],
  "products": [
    "price",
    "costPrice"
  ],
  "stores": [
    "cashCarryAmount"
  ],
  "purchases": [
    "unitCost",
    "totalCost",
    "sellPrice",
    "paymentAmount"
  ]
} as const;

export class ExactMoneyColumns1799000000000 implements MigrationInterface {
  name = 'ExactMoneyColumns1799000000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    // All changes are transactional on PostgreSQL. Do not silently clamp or discard values.
    for (const [table, columns] of Object.entries(MONEY_COLUMNS)) {
      for (const column of columns) {
        const field = '"' + column + '"';
        const invalid = await queryRunner.query(
          `SELECT 1 FROM "${table}" WHERE ${field}::text IN ('NaN','Infinity','-Infinity') LIMIT 1`,
        );
        if (invalid.length) throw new Error(`Invalid monetary value in ${table}.${column}`);
        await queryRunner.query(
          `ALTER TABLE "${table}" ALTER COLUMN ${field} TYPE numeric(15,2)
             USING round(${field}::text::numeric, 2)`,
        );
      }
    }
  }

  async down(): Promise<void> {
    throw new Error('Lossy numeric-to-real rollback is disabled. Restore the verified pre-migration backup instead.');
  }
}
