import type {
  CreateOrderPayload,
  CreateDailySettlementPayload,
  LocalOrder,
  LocalDailySettlement,
  SyncJob,
} from "../types";

function buildOrderCreateSyncJob(order: LocalOrder, makeId: (prefix: string) => string): SyncJob {
  const payload: CreateOrderPayload = {
    clientOrderId: order.clientOrderId,
    storeId: order.storeId,
    cashierName: order.cashierName,
    status: order.status,
    paymentMethod: order.paymentMethod,
    subtotal: order.subtotal,
    discount: order.discount,
    tax: order.tax,
    total: order.total,
    items: order.items,
    orderedAt: order.orderedAt,
    note: order.note,
  };

  return {
    id: makeId("job"),
    referenceId: order.clientOrderId,
    retries: 0,
    createdAt: order.createdLocallyAt || order.orderedAt,
    entity: "ORDER",
    action: "CREATE",
    payload,
  };
}

function buildDailySettlementCreateSyncJob(
  settlement: LocalDailySettlement,
  makeId: (prefix: string) => string,
): SyncJob {
  const payload: CreateDailySettlementPayload = {
    clientClosureId: settlement.clientClosureId,
    storeId: settlement.storeId,
    businessDate: settlement.businessDate,
    cashBoxAmount: settlement.cashBoxAmount,
    sharesAmount: settlement.sharesAmount,
    actualRemainingAmount: settlement.actualRemainingAmount,
    expectedRevenue: settlement.expectedRevenue,
    carryInAmount: settlement.carryInAmount,
    cycleStartedAt: settlement.cycleStartedAt,
    salesAmount: settlement.salesAmount,
    refundAmount: settlement.refundAmount,
    expensesAmount: settlement.expensesAmount,
    purchasesAmount: settlement.purchasesAmount,
    tawasiAmount: settlement.tawasiAmount,
    employeeWithdrawalsAmount: settlement.employeeWithdrawalsAmount,
    ordersCount: settlement.ordersCount,
    expensesCount: settlement.expensesCount,
    purchasesCount: settlement.purchasesCount,
    withdrawalsCount: settlement.withdrawalsCount,
    paymentsAmount: settlement.paymentsAmount,
    inventorySnapshots: settlement.inventorySnapshots,
    note: settlement.note,
    syncedAt: settlement.syncedAt,
  };

  return {
    id: makeId("job"),
    referenceId: settlement.clientClosureId,
    retries: 0,
    createdAt: settlement.createdLocallyAt || settlement.syncedAt,
    entity: "DAILY_SETTLEMENT",
    action: "CREATE",
    payload,
  };
}

function recoveryKey(entity: string, storeId: string, referenceId: string): string {
  return JSON.stringify([entity, storeId, referenceId]);
}

/** Recover missing create jobs without resetting retries, conflicts or queue order. */
export function recoverPendingCreateJobs(
  queue: SyncJob[],
  orders: LocalOrder[],
  settlements: LocalDailySettlement[],
  makeId: (prefix: string) => string,
): SyncJob[] {
  const recovered = [...queue];
  const known = new Map<string, number>();
  for (const [index, job] of recovered.entries()) {
    const entity = job.entity ?? job.type;
    const payload = job.payload as { storeId?: string };
    if ((entity === "ORDER" || entity === "DAILY_SETTLEMENT") && payload?.storeId) {
      known.set(recoveryKey(entity, payload.storeId, job.referenceId), index);
    }
  }

  for (const order of orders) {
    if (order.synced === true) continue;
    const key = recoveryKey("ORDER", order.storeId, order.clientOrderId);
    if (!known.has(key)) {
      known.set(key, recovered.length);
      recovered.push(buildOrderCreateSyncJob(order, makeId));
    }
  }
  for (const settlement of settlements) {
    if (settlement.synced === true) continue;
    const key = recoveryKey("DAILY_SETTLEMENT", settlement.storeId, settlement.clientClosureId);
    const index = known.get(key);
    if (index === undefined) {
      known.set(key, recovered.length);
      recovered.push(buildDailySettlementCreateSyncJob(settlement, makeId));
      continue;
    }
    const job = recovered[index];
    const payload = job.payload as CreateDailySettlementPayload;
    // Recover snapshots omitted by older clients, preserving the original job metadata.
    if (payload.inventorySnapshots === undefined && settlement.inventorySnapshots !== undefined) {
      recovered[index] = {
        ...job,
        payload: { ...payload, inventorySnapshots: settlement.inventorySnapshots },
      } as SyncJob;
    }
  }
  return recovered;
}
