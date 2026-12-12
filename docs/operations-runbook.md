# Zirba production readiness and disaster recovery

No production commands are run by CI. The VPS and Neon configuration remain unchanged.

## Before deployment
- Confirm the exact approved Git commit and green build/tests, and create a verified backup. Keep the prior image and configuration.
- Confirm the production JWT secret, allowed CORS origins, reverse proxy trust, and PostgreSQL certificate verification policy. Do not copy test credentials or CI environment values to production.
- Verify that all devices have uploaded pending offline operations before a credential rotation, application reset, or database recovery. Never wipe AsyncStorage.
- The API must be updated before the frontend that calls the order reconciliation route. Do not apply a schema migration unless separately approved.

## Health and monitoring
- GET /api/health is process liveness.
- GET /api/ready runs a minimal SELECT 1 and returns 503 when database access fails or exceeds the three-second deadline. Monitor it at a modest interval (e.g. 60 seconds); a timeout is not a request cancellation.
- Check authenticated sales and inventory requests on staging; avoid logging Authorization, passwords, database URLs, or request bodies.
- Monitor request latency/error rates, disk and memory, PostgreSQL connection count, offline queue failures, and financial consistency warnings. No live monitoring agent or scheduled alert has been installed.
- Dashboard cache is bounded to 128 date ranges, with a 30-second TTL. Direct SQL writes may still be visible only after a refresh and cache expiry.

## Backups
Use a compatible PostgreSQL client and an explicit, direct database connection (not a transaction pooler). Configure a protected libpq service and passfile outside the repository. Do not echo credentials. Example after configuring the service:
```sh
PGSERVICE=zirba-backup PGPASSFILE=/root/.pgpass \
  ./ops/backup-postgres.sh /srv/backups/zirba
```
The script creates a private custom-format dump and validates its archive list before publishing it. It does not modify the source database. Keep backup directories private, encrypt off-host copies, define retention and access, and monitor failures. Do not confuse an archive-list check with a restore test.

Restore into a separately provisioned disposable database, never the existing production database, using `pg_restore --exit-on-error --no-owner --no-acl`. Verify counts, sales totals, inventory and settlement consistency, and application login in staging before considering a controlled recovery. CI exercises actual backup and restore against the isolated PostgreSQL service and compares counts. Production recovery time and recovery point objectives must be established with the owner.

## Remaining database decisions
- Persistent deletion tombstones and atomic protection against replay require separate approval for schema/migration and backfill.
- Monetary `real` to exact numeric conversion requires an approved rounding policy, a backup, reconciliation of historical sales and settlements, and compatibility tests. Do not silently rewrite amounts.
- Product name to ID migration needs historical matching and duplicate-name handling.
- Direct SQL deletion bypasses inventory deltas. Review affected records rather than silently adjusting stock, closed settlements, or cash balances.

## Dependencies
CI reports existing advisories, including transitive build/tooling packages; report-only does not imply a clean audit. Remaining major upgrades (TypeORM, SQLite and Expo/React Native) need compatibility work and device testing. No forced upgrades are performed in this phase.
