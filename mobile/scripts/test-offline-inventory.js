const assert = require("node:assert/strict");
const fs = require("node:fs");
const ts = require("typescript");
require.extensions[".ts"] = (module, filename) => module._compile(ts.transpileModule(fs.readFileSync(filename, "utf8"), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
}).outputText, filename);
const { buildOfflineInventory } = require("../src/controllers/offlineInventory.ts");
const a = { id: "local-a", clientProductId: "a", name: "Renamed", unitType: "PIECE", price: 10, costPrice: 5 };
const b = { id: "local-b", clientProductId: "b", name: "Original", unitType: "PIECE", price: 10, costPrice: 5 };
const c = { id: "local-c", clientProductId: "c", name: "Original", unitType: "PIECE", price: 10, costPrice: 5 };
const timestamp = "2026-12-12T10:00:00Z";
const item = (id, qty) => ({ productClientId: id, productName: "Original", quantity: qty });
const result = buildOfflineInventory({
  allMergedOrderRows: [
    { orderedAt: timestamp, status: "COMPLETED", items: [item("a", 3), item("b", 2), item(undefined, 4)] },
    { orderedAt: timestamp, status: "REFUNDED", items: [item("a", 1)] },
  ],
  mergedPurchaseRows: [{ productName: "Original", quantity: 10, purchaseDate: "2026-12-12", occurredAt: timestamp }, { productClientId: "a", productName: "Original", quantity: 5, purchaseDate: "2026-12-12", occurredAt: timestamp }, { productClientId: "b", productName: "Original", quantity: 99, purchaseKind: "PAYMENT", purchaseDate: "2026-12-12", occurredAt: timestamp }],
  mergedInventoryDestructions: [{ productClientId: "b", quantity: 1, destroyedAt: timestamp }],
  latestInventoryAdjustmentByProduct: new Map(),
  posProducts: [a,b,c],
  productByNormalizedName: new Map([["renamed",a],["original",c]]),
  todayDate: "2026-12-12",
  normalizeProductKey: x => x.trim().toLowerCase(),
  normalizeIsoTimestamp: x => x,
  toBusinessDateFromTimestamp: x => x.slice(0,10),
  toIsoDateOnlyInTimeZone: x => x.toISOString().slice(0,10),
});
assert.deepEqual(result.map(x => [x.productId,x.remainingQty]), [["local-a",3],["local-b",-3],["local-c",6]]);
console.log("Offline stock: stable ID, renamed product, duplicate name, refund and destruction passed.");
