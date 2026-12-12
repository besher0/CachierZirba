const assert = require("node:assert/strict");
const fs = require("node:fs");
const ts = require("typescript");
require.extensions[".ts"] = (module, filename) => module._compile(ts.transpileModule(fs.readFileSync(filename, "utf8"), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
}).outputText, filename);
const { isSettlementCycleRecord, isSettlementCycleExpense, filterExpenseRows } = require("../src/controllers/reportFilters.ts");
const today = "2026-12-09", close = "2026-12-09T18:00:00.000Z", now = "2026-12-09T20:00:00.000Z";
const matches = (date, occurred) => isSettlementCycleRecord(date, occurred, close, today, now);
assert.equal(matches(today, close), false);
assert.equal(matches(today, "2026-12-09T21:00:01+03:00"), true);
assert.equal(matches(today, "2026-12-09T17:59:59Z"), false);
assert.equal(matches(today, "invalid"), true);
assert.equal(matches("2026-12-08", "invalid"), false);
assert.equal(isSettlementCycleRecord(today, "2026-12-09T20:00:01Z", null, today, now), false);
assert.equal(isSettlementCycleRecord(today, now, null, today, now), true);
assert.equal(isSettlementCycleRecord("2026-12-10", "", null, today, now), false);
const row = { expenseDate: today, occurredAt: close };
assert.equal(isSettlementCycleExpense({...row, cycleStartClosureId: "close"}, "close", matches), true);
assert.equal(isSettlementCycleExpense({...row, cycleStartClosureId: "other"}, "close", matches), false);
assert.equal(isSettlementCycleExpense({...row, cycleStartClosureId: null}, null, matches), true);
assert.equal(isSettlementCycleExpense(row, "close", matches), false);
const expenses = [
  { id: 1, category: "CLEANING", expenseDate: today, description: "Soap" },
  { id: 2, category: "CLEANING", expenseDate: "2026-12-10", description: "SOAP" },
  { id: 3, category: "OTHER", expenseDate: today, description: "soap" },
  { id: 4, category: "CLEANING", expenseDate: today, description: "Water" },
];
assert.deepEqual(filterExpenseRows(expenses, { category: "CLEANING", from: today, to: today, text: "sOaP" }).map(x => x.id), [1]);
assert.deepEqual(filterExpenseRows(expenses, { category: "ALL", from: "", to: "", text: "" }), expenses);
assert.equal(expenses.length, 4);
console.log("Report filters: close boundary, first cycle, legacy rows, date/category/text filters passed.");
