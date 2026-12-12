# Order deletion reconciliation (no schema changes)

## Root cause
Orders cached in AsyncStorage remain after server deletion. The list API is paginated, so absence from a page is not authoritative. The previous POS sync acknowledgement was deferred and recovery could replay stale create jobs after restart. A hard delete removes the server's only evidence of the client order ID.

## Implemented
- Read-only authenticated POST /api/orders/reconcile with explicit storeId and 1–200 clientOrderIds. It returns an exact partition into existingIds and missingIds; it uses the same store access rules as order creation. No migrations, writes, inventory reconciliation or financial updates are performed.
- Only a previously server-observed or locally acknowledged order is a candidate for deletion. New offline sales are never selected just because they are absent from the API.
- Exact, validated response required. Network/authorization/invalid response or an old server without this route must never purge local data.
- Per-device receipts (accepted/missing) are stored under zirba.order.receipt.v1 keys scoped to store and order ID. Confirmed missing is absorbing. Persist before pruning order cache and matching create jobs. The actual send path checks the receipt and known acknowledgements before posting; startup recovers outstanding jobs without replaying known accepted ones.
- Active screen, reconnect, foreground and periodic checks reconcile the selected store. Reports and invoice view are invalidated on confirmed deletion; live sales summaries are refreshed, while finalized settlements remain unchanged. Old filtered/list responses cannot reinsert a confirmed deleted order into merged history.
- No AsyncStorage reset. No schema or production configuration changes.

## Limits requiring separate approval
A hard-deleted order is indistinguishable from an order that has never been uploaded if a device lacks acknowledgement (lost response, crashed before saving receipt, old app, fresh install, or direct SQL deletion). An exact existence check cannot prevent that device from creating the same ID again. Do not claim global anti-resurrection without durable server tombstones. A race between an acknowledged write and hard delete also needs database-level coordination. Local receipts are not a substitute for server-side protection.

Proposed follow-up (NOT implemented): persistent order-deletion ledger with unique clientOrderId, storeId and deletedAt, populated atomically on deletion including approved direct SQL deletes (e.g. trigger); prevent recreation in POST /orders in a transaction; return a distinct deleted response for known tombstones. Define retention and existing deleted-ID backfill with business owner. Without historical evidence, do not invent tombstones. Approval is required for schema, migration and production backfill.

## Financial implications
Direct SQL delete bypasses inventory delta application. Inventory balance, cash-carry values, and archived daily settlement snapshots may disagree with current order-derived totals. Live product-sales reports aggregate remaining orders. No automatic financial/inventory correction is performed by this change. Review reconciliation discrepancies and accounting history before any authorized adjustment.

## Validation
Backend E2E uses a disposable SQLite database, and PostgreSQL integration uses local zirba_ci. Mobile tests simulate two independent AsyncStorage instances and restart, stale queue, pagination/branch, interruption, and storage failure. Real devices, older builds and a real Neon deployment still require a staging acceptance test. Do not deploy only the frontend if the backend route is unavailable; the frontend fails safely but cannot reconcile.
