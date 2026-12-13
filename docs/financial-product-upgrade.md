# Financial precision and purchase identity rollout

The new migrations alter monetary columns in nine tables to numeric(15,2) (two decimal places, up to 9,999,999,999,999.99). TypeORM returns JavaScript numbers to preserve the existing API. This changes database storage precision, not all JavaScript calculations or JSON order-item snapshots. Legacy float values are converted from their PostgreSQL text representation and rounded to two decimals. Lost float precision cannot be recovered. The migration fails on incompatible values rather than clamping them. A downgrade to real is disabled.

Purchase productClientId is nullable. New catalog supply/stock-only purchases carry the stable client ID from the selected catalog item; manual payment and Tawasi rows do not require one. Legacy purchases keep their original name-based fallback; no speculative historical backfill or automatic stock correction. Historical rows with duplicate/renamed product names need a reviewed mapping before backfill. Changing a purchase to a different catalog product requires an explicit new identifier. The schema deliberately does not enforce a foreign key because offline and historical product IDs can outlive catalog records.

## Deployment gate

Do not restart production with this build until the database upgrade is approved for the actual deployment window. Current TypeORM configuration applies registered migrations at startup. Verify a direct PostgreSQL backup and restore, check row counts and financial totals before/after on a clone, inspect stock discrepancies separately, and plan for table rewrite locks. Do not deploy the mobile build first. No production data is modified by CI.

## Monitoring

`ops/check-readiness.sh http://127.0.0.1:3003/api` checks liveness and readiness, returning nonzero on HTTP or network failure. Run from an approved host or scheduled monitor. This is a probe, not an installed production monitor or alert. Native Android/iOS device acceptance tests require physical devices or an approved test environment.

No server-side order-deletion ledger or tombstone migration is included.

## Operational checks added

Run the read-only `ops/preflight-financial-product-upgrade.sql` on a verified clone before approving migration. It reports non-finite/out-of-range monetary columns and current-name matching categories; a unique current name is not proof of historical identity. Compare converted totals to business-approved baseline reports. The systemd units under `ops/systemd` are inactive templates for the existing loopback API port. After approved server access and deployment, install the two units and enable the timer; inspect `journalctl -u zirba-readiness.service`. A failed probe is recorded in systemd; remote alert routing still requires an approved notification target.
