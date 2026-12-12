const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");

require.extensions[".ts"] = (module, filename) => {
  const output = ts.transpileModule(fs.readFileSync(filename, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  }).outputText;
  module._compile(output, filename);
};

const {
  orderKey, knownOrderIds, confirmedMissing, removeConfirmedOrders,
  removeAcknowledgedOrderJobs, createOrderReceiptStore, deliverOrderWithReceipt,
} = require(path.join(__dirname, "../src/controllers/orderDeletionSync.ts"));
const { recoverPendingCreateJobs } = require(path.join(__dirname, "../src/controllers/syncQueueRecovery.ts"));

function identity(id, storeId = "store-a") { return { storeId, clientOrderId: id }; }
function local(id, synced, storeId) {
  return {
    ...identity(id, storeId), synced, createdLocallyAt: "2026-01-01T10:00:00Z",
    orderedAt: "2026-01-01T10:00:00Z", subtotal: 100, discount: 0, tax: 0, total: 100,
    cashierName: "Test", status: "COMPLETED", paymentMethod: "CASH", items: [],
  };
}
function job(row) {
  return {
    id: JSON.stringify(["job", orderKey(row)]), referenceId: row.clientOrderId,
    entity: "ORDER", action: "CREATE", retries: 0, createdAt: row.createdLocallyAt,
    payload: row,
  };
}
function disk() {
  const values = new Map();
  return {
    failRead: false, failWrite: false,
    async getItem(key) { if (this.failRead) throw Error("storage read failed"); return values.get(key) ?? null; },
    async setItem(key, value) { if (this.failWrite) throw Error("storage write failed"); values.set(key, value); },
  };
}

async function main() {
  const deleted = local("deleted", true);
  const old = local("old-page", true);
  const pending = local("new-offline", false);
  const otherStore = local("deleted", false, "store-b");
  const remote = [identity("recent"), identity("remote-only"), identity("foreign", "store-b")];
  const cache = [deleted, old, pending, otherStore];
  const queue = cache.map(job);
  const ids = knownOrderIds("store-a", cache, remote);
  assert.deepEqual(ids, ["deleted", "old-page", "recent", "remote-only"]);
  // A filtered or paginated page containing only "recent" is never used as proof.
  const response = { storeId: "store-a", existingIds: ["old-page", "recent"], missingIds: ["deleted", "remote-only"] };
  const missing = new Set(confirmedMissing("store-a", ids, response).map(id => orderKey(identity(id))));
  assert.deepEqual(removeConfirmedOrders(cache, missing), [old, pending, otherStore]);
  assert.deepEqual(removeAcknowledgedOrderJobs(queue, missing), [job(old), job(pending), job(otherStore)]);
  assert.deepEqual(removeConfirmedOrders(remote, missing), [remote[0], remote[2]]);
  for (const invalid of [
    { ...response, storeId: "store-b" },
    { ...response, existingIds: ["recent"] },
    { ...response, existingIds: ["deleted", "recent"] },
    { ...response, missingIds: ["deleted", "new-offline"] },
    null,
  ]) {
    assert.throws(() => confirmedMissing("store-a", ids, invalid));
    assert.equal(cache.length, 4);
    assert.equal(queue.length, 4);
  }

  const server = new Map([deleted, old].map(row => [orderKey(row), row]));
  let sends = 0;
  let online = true;
  const deviceA = disk();
  const deviceB = disk();
  let a = createOrderReceiptStore(deviceA);
  let b = createOrderReceiptStore(deviceB);
  const deliver = (receipts, row, known = false) => deliverOrderWithReceipt(row, {
    receipts, isKnownAccepted: () => known,
    isConfirmedMissing: () => false, assertCanSend: () => {},
    send: async () => {
      sends++;
      if (!online) throw Error("network unavailable");
      server.set(orderKey(row), row);
      return row;
    },
  });
  // Two independent devices acknowledge the order, then observe an exact missing result.
  await a.record(deleted, "accepted");
  await b.record(deleted, "accepted");
  server.delete(orderKey(deleted));
  await Promise.all([a.record(deleted, "missing"), b.record(deleted, "missing")]);
  // New instances simulate process restart and stale queue replay.
  a = createOrderReceiptStore(deviceA);
  b = createOrderReceiptStore(deviceB);
  assert.equal((await deliver(a, deleted)).kind, "missing");
  assert.equal((await deliver(b, deleted)).kind, "missing");
  assert.equal(sends, 0);
  assert.equal(server.has(orderKey(deleted)), false);
  await a.record(deleted, "accepted");
  assert.equal(await a.get(deleted), "missing");
  assert.equal(await a.get(otherStore), undefined);
  // Even after the local order and queue rows are both gone, a restart loads deletion evidence.
  const restartedMissing = await createOrderReceiptStore(deviceA).listMissingKeys();
  assert.deepEqual([...restartedMissing], [orderKey(deleted)]);
  assert.deepEqual(removeConfirmedOrders([deleted, otherStore], restartedMissing), [otherStore]);
  assert.equal((await createOrderReceiptStore(deviceB).listMissingKeys()).has(orderKey(deleted)), true);

  // The actual new local order survives interruption and can be sent after reconnect.
  online = false;
  await assert.rejects(deliver(a, pending), /network unavailable/);
  assert.equal(await a.get(pending), undefined);
  const recovered = recoverPendingCreateJobs([job(pending)], [pending], [], () => "unused");
  assert.deepEqual(recovered, [job(pending)]);
  online = true;
  assert.equal((await deliver(a, pending)).kind, "accepted");
  const afterFirst = sends;
  a = createOrderReceiptStore(deviceA);
  assert.equal((await deliver(a, pending)).kind, "accepted");
  assert.equal(sends, afterFirst);
  assert.equal(server.has(orderKey(pending)), true);

  // Legacy acknowledged record: a stale queue must not POST even before a receipt exists.
  const legacy = local("legacy", true);
  assert.equal((await deliver(a, legacy, true)).kind, "accepted");
  assert.equal(sends, afterFirst);

  // Failed durable acknowledgement: keep retryable evidence in memory and do not POST twice.
  const failedWrite = local("write-failure", false);
  deviceA.failWrite = true;
  await assert.rejects(deliver(a, failedWrite), /storage write failed/);
  const afterWriteFailure = sends;
  deviceA.failWrite = false;
  assert.equal((await deliver(a, failedWrite)).kind, "accepted");
  assert.equal(sends, afterWriteFailure);

  // A storage read failure cannot be treated as evidence of a fresh order.
  const unknown = local("read-failure", false);
  deviceA.failRead = true;
  await assert.rejects(deliver(a, unknown), /storage read failed/);
  assert.equal(sends, afterWriteFailure);
  deviceA.failRead = false;
  console.log("Order deletion sync: scoped candidates, exact checks, two devices, restart, offline, storage errors and replay tests passed.");
}
main().catch(error => { console.error(error); process.exitCode = 1; });
