# Security rollout (phase 1)

Do not deploy until the following are checked.

- Production must have a private JWT_SECRET of at least 32 characters. Keep the existing secret if it already satisfies this; otherwise plan a controlled rotation and re-login of every device. Verify that pending offline jobs survive before logging out or rotating. Never print the secret.
- JWT_EXPIRES_IN defaults to 7d only when unset; existing explicit values remain unchanged. Review shorter session duration and offline behavior separately.
- Existing production accounts and password hashes are preserved. Missing default accounts are created only with explicit bootstrap passwords (minimum 12 characters). The four ZIRBA_BOOTSTRAP_* variables are optional for an already provisioned database; remove them after provisioning. Existing legacy account names are not automatically renamed in production.
- Authentication now loads the current user for protected requests; deactivation and role changes take effect immediately. This adds a DB lookup per protected request. Password rotation and revocation of previously issued tokens still require a separate plan.
- Authentication requests are rate limited in memory per instance (120/IP and 12/IP+username per 5 minutes, shared between login/change-password). For a single Docker API behind Nginx, confirm trusted forwarded IP configuration before setting TRUST_PROXY_HOPS=1. Never trust arbitrary forwarded headers. A distributed deployment needs a shared rate limiter.
- CORS allowlist is opt-in via CORS_ENFORCE_ALLOWLIST=true. Set CORS_ORIGINS to actual allowed browser origins first. Native clients do not require browser CORS.
- Orders reject cross-store duplicate client order identifiers, including concurrent unique-conflict retries.
- No production database schema changes or password updates in this phase.

## Validation before deployment
Use an isolated test environment (never production DATABASE_URL):
```sh
cd backend
npm ci
npm run build
npm test -- --runInBand
npm run test:e2e -- --runInBand
```
Then verify login, disabled account rejection, cross-store authorization, offline queue replay and a fresh staging startup. Verify any proxy-level rate limits independently.

## Remaining work
Financial exact numeric storage and server-side calculations need historical-data and offline reconciliation tests; product identifier migration, controller decomposition, PostgreSQL integration tests, CI, backup recovery and performance measurement are separate changes.

## Financial consistency observation
`ORDER_TOTAL_VALIDATION=warn` (default when absent) checks the sum of submitted line totals and subtotal/discount/tax arithmetic using integer minor units. It logs issue categories only, without customer data or amounts. It does not change order values, compare against current catalog prices, or block an existing offline client. `enforce` rejects inconsistent new orders; test and reconcile historical/offline scenarios before enabling it. `off` disables observation. Existing idempotent retries remain unaffected. Converting PostgreSQL `real` columns to exact decimal storage remains a separate data migration requiring a verified backup and reconciliation.
