# Dependency remediation

Compatible changes applied:
- backend brace-expansion 1.1.14 -> 1.1.22;
- sqlite3 retained for local development and SQLite regression tests, moved to devDependencies because production requires PostgreSQL;
- mobile PostCSS override to patched 8.5.x (tested full Expo web export);
- mobile ws 7.5.10 -> 7.5.15.

The remaining audit findings include dependency chains for TypeORM/glob/minimatch, SQLite/tar and Expo/React Native tooling. The audit is report-only; do not treat green CI as proof of zero vulnerabilities. npm proposes breaking direct upgrades for some remaining chains. Do not apply npm audit fix --force in production. Separately test approved major upgrades, native Android/iOS builds, and PostgreSQL migration compatibility.

SQLite is still present in ordinary development npm ci. An omit-dev installation is intended for PostgreSQL, not the SQLite development fallback. Optional peer dependencies may still appear in the production audit.

No runtime configuration, production data or database schema was changed by these dependency updates.
