# Stable product identifiers without a schema migration

New POS sales/refunds and settlement adjustment order items carry the optional productClientId inside the existing items JSON column. Live inventory deltas and history reconciliation prefer this reference. A product rename, duplicate name or catalog deletion does not redirect an explicitly identified sale. An explicitly identified historical or offline item may refer to a product not currently in the catalog; the balance keeps that reference rather than assigning the quantity to a different product. Catalog products are global, inventory remains store-scoped. The identifier is a client-provided reference, not a server-side foreign key.

Old clients and historical lines without a reference retain name-based fallback. No historical records are rewritten. Purchases still use productName because the purchases table has no stable product reference. An approved migration must add nullable productClientId and a reviewed historical mapping; duplicate/renamed products require manual review, not guessed IDs. Existing balances may already contain historical discrepancies; no automatic correction or repair is performed.

Deploy backend before clients that send productClientId. Test offline and refund flows on devices. Sales report aggregation by display name has not been changed; changing reporting grouping requires separate agreement on historical presentation.

Offline stock computation is extracted and uses the same explicit ID where available, including destruction movements. Manual lines and legacy purchases still use name fallback.
