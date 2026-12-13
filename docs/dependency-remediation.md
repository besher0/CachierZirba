# Dependency remediation

Compatible changes applied:
- backend brace-expansion 1.1.14 -> 1.1.22;
- sqlite3 retained for local development and SQLite regression tests, moved to devDependencies because production requires PostgreSQL;
- mobile PostCSS override to patched 8.5.x (tested full Expo web export);
- mobile ws 7.5.10 -> 7.5.15.

The remaining audit findings include dependency chains for TypeORM/glob/minimatch, SQLite/tar and Expo/React Native tooling. The audit is report-only; do not treat green CI as proof of zero vulnerabilities. npm proposes breaking direct upgrades for some remaining chains. Do not apply npm audit fix --force in production. Separately test approved major upgrades, native Android/iOS builds, and PostgreSQL migration compatibility.

SQLite is still present in ordinary development npm ci. An omit-dev installation is intended for PostgreSQL, not the SQLite development fallback. Optional peer dependencies may still appear in the production audit.

No runtime configuration, production data or database schema was changed by these dependency updates.

## December 13 upgrade

TypeORM 1.1.4 and better-sqlite3 12.x replace the older ORM and SQLite driver. The production PostgreSQL path remains unchanged; local SQLite now uses the supported synchronous driver. Candidate CI run 49099737891 on Node 20 passed backend build, 74 unit tests and 36 integration tests (SQLite and disposable PostgreSQL, including migration SQL). The candidate npm audit --omit=dev reported zero vulnerabilities, but full development audit still reported 19 moderate findings. No production migration or deployment performed. Production Node 20 must meet TypeORM's minimum 20.19.0; verify actual runtime before deployment.
