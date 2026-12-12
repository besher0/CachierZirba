const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");

require.extensions[".ts"] = (module, filename) => {
  const source = fs.readFileSync(filename, "utf8");
  const output = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2020,
      esModuleInterop: true,
    },
  }).outputText;
  module._compile(output, filename);
};

const { getSyncInvalidationPlan } = require(path.join(
  __dirname,
  "../src/controllers/syncQueueInvalidation.ts",
));
const {
  getNextSyncRetryDelayMs,
  SYNC_RETRY_BASE_DELAY_MS,
  SYNC_RETRY_MAX_DELAY_MS,
} = require(path.join(__dirname, "../src/controllers/syncQueueRetry.ts"));

function job(entity, action = "CREATE", payload = { storeId: "store-1" }) {
  return {
    id: `${entity}:${action}`,
    referenceId: "ref-1",
    createdAt: "2026-01-01T00:00:00.000Z",
    retries: 0,
    entity,
    action,
    payload,
  };
}

assert.deepEqual(getSyncInvalidationPlan(job("ORDER", "CREATE")), {
  keys: ["orders:store-1", "settlement:store-1"],
  prefixes: ["dashboard:", "product-sales:store-1:"],
});

assert.deepEqual(getSyncInvalidationPlan(job("EXPENSE", "UPDATE")), {
  keys: ["expenses:store-1", "settlement:store-1"],
  prefixes: [],
});

assert.deepEqual(getSyncInvalidationPlan(job("EXPENSE", "DELETE")), {
  keys: ["expenses:store-1", "settlement:store-1"],
  prefixes: [],
});

assert.deepEqual(getSyncInvalidationPlan(job("PURCHASE", "CREATE")), {
  keys: ["inventory:store-1", "settlement:store-1"],
  prefixes: [],
});

assert.deepEqual(getSyncInvalidationPlan(job("PURCHASE", "DELETE")), {
  keys: ["inventory:store-1", "settlement:store-1"],
  prefixes: [],
});

assert.deepEqual(getSyncInvalidationPlan(job("EMPLOYEE", "CREATE")), {
  keys: ["employees:store-1"],
  prefixes: [],
});

assert.deepEqual(
  getSyncInvalidationPlan(job("EMPLOYEE_WITHDRAWAL", "DELETE")),
  {
    keys: ["employees:store-1", "settlement:store-1"],
    prefixes: [],
  },
);

assert.deepEqual(getSyncInvalidationPlan(job("PRODUCT", "UPDATE")), {
  keys: ["products:global"],
  prefixes: [],
});

assert.equal(getNextSyncRetryDelayMs(SYNC_RETRY_BASE_DELAY_MS), 20000);
assert.equal(getNextSyncRetryDelayMs(20000), 40000);
assert.equal(
  getNextSyncRetryDelayMs(SYNC_RETRY_MAX_DELAY_MS),
  SYNC_RETRY_MAX_DELAY_MS,
);

const {
  getRunnableSyncJobs,
  isExistingSettlementConflict,
  isClientIdentifierConflict,
  settlementDependencyKey,
} = require(path.join(__dirname, "../src/controllers/syncQueuePolicy.ts"));

const settlement = { ...job("DAILY_SETTLEMENT"), id: "settlement" };
const audit = { ...job("ORDER"), id: "audit", referenceId: "audit_1" };
const otherStoreAudit = {
  ...audit, id: "other-audit", payload: { storeId: "store-2" },
};
const normalOrder = { ...job("ORDER"), id: "normal" };
assert.deepEqual(getRunnableSyncJobs([normalOrder, audit, settlement]), [
  normalOrder, settlement, audit,
]);
assert.deepEqual(getRunnableSyncJobs([audit, { ...settlement, permanentFailure: true }, otherStoreAudit]), [
  otherStoreAudit,
]);
assert.notEqual(settlementDependencyKey(audit), settlementDependencyKey(otherStoreAudit));
assert.equal(isExistingSettlementConflict(409, JSON.stringify({
  message: "Daily settlement already exists for this store and business date.",
})), true);
assert.equal(isExistingSettlementConflict(409, JSON.stringify({
  message: "Client identifier is already in use.",
})), false);
assert.equal(isExistingSettlementConflict(409, "Unknown conflict"), false);
assert.equal(isExistingSettlementConflict(400, "Daily settlement already exists for this store and business date."), false);
assert.equal(isClientIdentifierConflict(409, JSON.stringify({
  message: "Client identifier is already in use.",
})), true);
assert.equal(isClientIdentifierConflict(409, "Unknown conflict"), false);

const { recoverPendingCreateJobs } = require(path.join(
  __dirname, "../src/controllers/syncQueueRecovery.ts",
));
let recoveryIds = 0;
const makeRecoveryId = (prefix) => prefix + "_" + ++recoveryIds;
const cachedSettlement = {
  clientClosureId: "closure-1",
  storeId: "store-1",
  businessDate: "2026-01-01",
  cashBoxAmount: 20,
  sharesAmount: 10,
  actualRemainingAmount: 50,
  synced: false,
  createdLocallyAt: "2026-01-01T00:00:00.000Z",
  syncedAt: "2026-01-01T00:00:00.000Z",
  inventorySnapshots: [{ productClientId: "cake", quantity: 3.25 }],
};
const recovered = recoverPendingCreateJobs([], [], [cachedSettlement], makeRecoveryId);
assert.equal(recovered.length, 1);
assert.deepEqual(recovered[0].payload.inventorySnapshots, cachedSettlement.inventorySnapshots);
const existingFailure = {
  ...recovered[0],
  retries: 5,
  permanentFailure: true,
  payload: { ...recovered[0].payload, inventorySnapshots: undefined },
};
const restored = recoverPendingCreateJobs([existingFailure], [], [cachedSettlement], makeRecoveryId);
assert.equal(restored.length, 1);
assert.equal(restored[0].id, existingFailure.id);
assert.equal(restored[0].retries, 5);
assert.equal(restored[0].permanentFailure, true);
assert.deepEqual(restored[0].payload.inventorySnapshots, cachedSettlement.inventorySnapshots);
assert.deepEqual(recoverPendingCreateJobs([], [], [{ ...cachedSettlement, synced: true }], makeRecoveryId), []);
const differentStore = { ...cachedSettlement, storeId: "store-2" };
assert.equal(recoverPendingCreateJobs(recovered, [], [differentStore], makeRecoveryId).length, 2);
assert.equal(recoverPendingCreateJobs(recovered, [], [cachedSettlement], makeRecoveryId)[0], recovered[0]);

console.log("sync invalidation, retry, settlement policy and recovery tests passed");
