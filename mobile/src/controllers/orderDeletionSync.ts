import type { ApiOrder, LocalOrder, SyncJob } from "../types";

export type OrderIdentity = { storeId: string; clientOrderId: string };
export type OrderEvidence = "accepted" | "missing";
export type OrderCheck = { storeId: string; existingIds: string[]; missingIds: string[] };
export const ORDER_CHECK_BATCH = 200;

export function orderKey(order: OrderIdentity): string {
  return JSON.stringify([order.storeId, order.clientOrderId]);
}

export function orderJobIdentity(job: SyncJob): OrderIdentity | undefined {
  if ((job.entity ?? job.type) !== "ORDER") return undefined;
  const payload = job.payload as Partial<OrderIdentity>;
  if (!payload?.storeId || payload.clientOrderId !== job.referenceId) return undefined;
  return { storeId: payload.storeId, clientOrderId: job.referenceId };
}

export function knownOrderIds(
  storeId: string,
  local: LocalOrder[],
  remote: ApiOrder[],
): string[] {
  return [...new Set([
    ...local.filter((row) => row.storeId === storeId && row.synced === true)
      .map((row) => row.clientOrderId),
    ...remote.filter((row) => row.storeId === storeId)
      .map((row) => row.clientOrderId),
  ])];
}

/** Treat an incomplete/mismatched response as a failed check, never as deletion. */
export function confirmedMissing(storeId: string, ids: string[], response: OrderCheck): string[] {
  if (!response || response.storeId !== storeId ||
      !Array.isArray(response.existingIds) || !Array.isArray(response.missingIds)) {
    throw new Error("Invalid order reconciliation response");
  }
  const expected = new Set(ids);
  const seen = new Set<string>();
  for (const id of [...response.existingIds, ...response.missingIds]) {
    if (!expected.has(id) || seen.has(id)) throw new Error("Invalid order reconciliation IDs");
    seen.add(id);
  }
  if (seen.size !== expected.size) throw new Error("Incomplete order reconciliation response");
  return response.missingIds;
}

export function removeConfirmedOrders<T extends OrderIdentity>(rows: T[], missing: ReadonlySet<string>): T[] {
  const next = rows.filter((row) => !missing.has(orderKey(row)));
  return next.length === rows.length ? rows : next;
}

export function removeAcknowledgedOrderJobs(queue: SyncJob[], acknowledged: ReadonlySet<string>): SyncJob[] {
  const next = queue.filter((job) => {
    const identity = orderJobIdentity(job);
    return !identity || !acknowledged.has(orderKey(identity));
  });
  return next.length === queue.length ? queue : next;
}

// Per-order durable receipt on this device. No global deletion claim is made.
// A missing receipt is not evidence that a new offline sale was deleted.
export function createOrderReceiptStore(storage: {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
}) {
  const prefix = "zirba.order.receipt.v1:";
  const memory = new Map<string, OrderEvidence>();
  let writes = Promise.resolve();
  const storageKey = (order: OrderIdentity) => prefix + encodeURIComponent(orderKey(order));

  async function get(order: OrderIdentity): Promise<OrderEvidence | undefined> {
    const key = orderKey(order);
    const current = memory.get(key);
    if (current) return current;
    const value = await storage.getItem(storageKey(order));
    if (value !== null && value !== "accepted" && value !== "missing") {
      throw new Error("Invalid local order receipt");
    }
    const latest = memory.get(key) ?? value ?? undefined;
    if (latest) memory.set(key, latest);
    return latest;
  }

  async function record(order: OrderIdentity, evidence: OrderEvidence): Promise<void> {
    const key = orderKey(order);
    // Retain evidence immediately, including when a write fails after a successful POST.
    if (memory.get(key) !== "missing") memory.set(key, evidence);
    const task = writes.catch(() => undefined).then(async () => {
      const persisted = await storage.getItem(storageKey(order));
      if (persisted !== null && persisted !== "accepted" && persisted !== "missing") {
        throw new Error("Invalid local order receipt");
      }
      const value = persisted === "missing" || memory.get(key) === "missing"
        ? "missing" : evidence;
      memory.set(key, value);
      await storage.setItem(storageKey(order), value);
    });
    writes = task;
    await task;
  }

  return { get, record };
}


export type OrderReceiptStore = ReturnType<typeof createOrderReceiptStore>;

/** The real queue delivery path, injectable so failures/restarts can be regression tested. */
export async function deliverOrderWithReceipt<T extends OrderIdentity>(
  identity: OrderIdentity,
  options: {
    receipts: OrderReceiptStore;
    isKnownAccepted: () => boolean;
    isConfirmedMissing: () => boolean;
    assertCanSend: () => void;
    send: () => Promise<T>;
  },
): Promise<{ kind: "missing" | "accepted"; order?: T }> {
  options.assertCanSend();
  const evidence = await options.receipts.get(identity);
  options.assertCanSend();
  if (evidence === "missing" || options.isConfirmedMissing()) {
    await options.receipts.record(identity, "missing");
    return { kind: "missing" };
  }
  if (evidence === "accepted" || options.isKnownAccepted()) {
    await options.receipts.record(identity, "accepted");
    return { kind: await options.receipts.get(identity) === "missing" ? "missing" : "accepted" };
  }
  // An unacknowledged, new local order must not be discarded based on absence.
  const order = await options.send();
  if (orderKey(order) !== orderKey(identity)) throw new Error("Order acknowledgement does not match request");
  await options.receipts.record(identity, "accepted");
  if (await options.receipts.get(identity) === "missing" || options.isConfirmedMissing()) {
    return { kind: "missing" };
  }
  return { kind: "accepted", order };
}
