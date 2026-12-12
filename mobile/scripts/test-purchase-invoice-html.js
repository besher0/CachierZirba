const assert = require("node:assert/strict");
const fs = require("node:fs");
const ts = require("typescript");
require.extensions[".ts"] = (module, filename) => module._compile(ts.transpileModule(fs.readFileSync(filename, "utf8"), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
}).outputText, filename);
const { buildPurchaseInvoiceHtml } = require("../src/controllers/purchaseInvoiceHtml.ts");
const row = { key: "a", productName: "<script>alert(1)</script>", purchaseKind: "SUPPLY", quantity: 2,
  unitCost: 10, totalCost: 20, sellPrice: 15, notes: ['a&b'], synced: false, pendingCount: 1 };
const html = buildPurchaseInvoiceHtml({
  generatedAt: "12/12/2026", activePurchaseInvoiceTitle: "فاتورة",
  selectedStore: { name: '<img src=x>' }, activePurchaseInvoiceDate: "2026-12-12",
  activePurchaseInvoiceNote: 'test"note', purchaseInvoiceRows: [row],
  purchaseInvoiceProductRows: [row], purchaseInvoiceTawasiRows: [],
  purchaseInvoicePaymentRows: [{ key: "payment", amount: 5, synced: true }],
  purchaseInvoiceTotal: 20, purchaseInvoicePaymentsTotal: 5, purchaseInvoiceBalance: 15,
  formatMoney: String, formatQuantity: String,
});
assert.ok(html.includes('dir="rtl"'));
assert.ok(html.includes("&lt;script&gt;alert(1)&lt;/script&gt;"));
assert.ok(html.includes("&lt;img src=x&gt;"));
assert.ok(html.includes("a&amp;b"));
assert.ok(html.includes("test&quot;note"));
assert.ok(html.includes("معلق (1)"));
assert.ok(html.includes("الرصيد المتبقي: 15"));
assert.ok(!html.includes("<script>"));
console.log("Purchase invoice HTML regression and escaping tests passed.");
