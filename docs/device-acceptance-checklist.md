# Physical device acceptance (not yet executed)

Run on an approved staging API using disposable store accounts. Do not reset a production app or delete its pending local orders. Record OS, build SHA and results.

- Android tablet/phone: login, choose permitted branch, input cash sale, refund, discounts, external keyboard, drag reorder, receipt printing.
- Android/iOS: create offline sale and supply; restart before reconnect; confirm exact-once sync, inventory identity, and no loss of pending local records.
- Two devices: verify known deleted order disappears after reconnect/refresh. No server deletion ledger is included; absence of local acknowledgement remains a known limitation.
- Reports: compare fractional monetary amounts, cashbox/share totals and archived settlements to staging data. Verify duplicate product names remain separated in inventory.
- Web and Windows desktop: open the same branch, verify receipt export/print and current balance. Validate access control and reconnect behavior.
- Backups: restore staging dump before schema migration, compare reports and inventory, test previous-client compatibility.

A successful Metro native export checks bundling only; it is not an APK/IPA build or evidence of real-device behavior. No production deployment or physical device test is implied.
