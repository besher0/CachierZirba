import { MigrationInterface, QueryRunner } from 'typeorm';

export class PurchaseProductIdentity1799100000000 implements MigrationInterface {
  name = 'PurchaseProductIdentity1799100000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('ALTER TABLE "purchases" ADD COLUMN IF NOT EXISTS "productClientId" varchar(100)');
    // Historical identity cannot be inferred safely from a mutable, non-unique name.
    // Leave existing rows unchanged. Old clients retain their original fallback.
  }
  async down(queryRunner: QueryRunner): Promise<void> {
    const rows = await queryRunner.query('SELECT 1 FROM "purchases" WHERE "productClientId" IS NOT NULL LIMIT 1');
    if (rows.length) throw new Error('Cannot discard recorded purchase identities.');
    await queryRunner.query('ALTER TABLE "purchases" DROP COLUMN "productClientId"');
  }
}
