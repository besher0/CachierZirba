import { useCallback, useEffect } from "react";
import { AppState } from "react-native";
import { STORAGE_KEYS } from "../config";
import { ApiError, reconcileOrders, postOrder } from "../services/api";
import { ApiOrder, CreateOrderPayload, LocalOrder, SyncJob } from "../types";
import { confirmedMissing, deliverOrderWithReceipt, knownOrderIds, orderKey, ORDER_CHECK_BATCH, removeAcknowledgedOrderJobs, removeConfirmedOrders, type OrderIdentity } from "./orderDeletionSync";
import { OrderHistoryRow, SettlementDayDetail, saveObject } from "../support/appSupport";
import { RefreshTimestamps } from "./controllerShared";
import type { OrderEvidence } from "./orderDeletionSync";

interface UseOrderReconciliationInput {
  isBuildingOrderRef: React.RefObject<boolean>;
  pendingOrderSyncMarkIdsRef: React.RefObject<Set<string>>;
  reportOrdersSyncVersionRef: React.RefObject<number>;
  refreshTimestampsRef: React.RefObject<RefreshTimestamps>;
  setOrders: React.Dispatch<React.SetStateAction<LocalOrder[]>>;
  setReportOrders: React.Dispatch<React.SetStateAction<LocalOrder[]>>;
  setQueue: React.Dispatch<React.SetStateAction<SyncJob[]>>;
  setRemoteOrders: React.Dispatch<React.SetStateAction<ApiOrder[]>>;
  orderReceipts: { get: (order: OrderIdentity) => Promise<OrderEvidence | undefined>; record: (order: OrderIdentity, evidence: OrderEvidence) => Promise<void>; listMissingKeys: () => Promise<Set<string>>; };
  setDeletedOrderKeys: React.Dispatch<React.SetStateAction<ReadonlySet<string>>>;
  deletedOrderKeysRef: React.RefObject<ReadonlySet<string>>;
  orderReconcileInFlightRef: React.RefObject<Set<string>>;
  orderSnapshotRef: React.RefObject<{ orders: LocalOrder[]; remoteOrders: ApiOrder[]; token: string; storeId: string; online: boolean; ready: boolean; }>;
  setSelectedOrderInvoice: React.Dispatch<React.SetStateAction<OrderHistoryRow | null>>;
  setSelectedSettlementDetail: React.Dispatch<React.SetStateAction<SettlementDayDetail | null>>;
  persistOrders: (next: LocalOrder[]) => void;
  flushDeferredArrayPersistence: () => void;
  flushOrdersPersistence: () => void;
  flushSyncQueuePersistence: () => void;
  persistSyncQueue: (next: SyncJob[]) => void;
}

export function useOrderReconciliation(input: UseOrderReconciliationInput) {
  const {
    isBuildingOrderRef, pendingOrderSyncMarkIdsRef, reportOrdersSyncVersionRef, refreshTimestampsRef, 
    setOrders, setReportOrders, setQueue, setRemoteOrders, orderReceipts, setDeletedOrderKeys, 
    deletedOrderKeysRef, orderReconcileInFlightRef, orderSnapshotRef, setSelectedOrderInvoice, 
    setSelectedSettlementDetail, persistOrders, flushDeferredArrayPersistence, flushOrdersPersistence, 
    flushSyncQueuePersistence, persistSyncQueue, 
  } = input;

  const applyOrderSyncMarks = useCallback((referenceIds: ReadonlySet<string>) => {
    if (referenceIds.size === 0) {
      return;
    }

    setOrders((previous) => {
      let changed = false;
      const next = previous.map((order) => {
        if (!referenceIds.has(orderKey(order)) || order.synced) {
          return order;
        }

        changed = true;
        return { ...order, synced: true };
      });

      if (changed) {
        persistOrders(next);
      }

      return changed ? next : previous;
    });
  }, [persistOrders]);

  const flushPendingOrderSyncMarks = useCallback(() => {
    if (pendingOrderSyncMarkIdsRef.current.size === 0) {
      return;
    }

    const referenceIds = new Set(pendingOrderSyncMarkIdsRef.current);
    pendingOrderSyncMarkIdsRef.current.clear();
    applyOrderSyncMarks(referenceIds);
  }, [applyOrderSyncMarks]);

  useEffect(() => {
    const subscription = AppState.addEventListener("change", (state) => {
      if (state !== "active") {
        flushDeferredArrayPersistence();
        flushOrdersPersistence();
        flushPendingOrderSyncMarks();
        flushSyncQueuePersistence();
      }
    });

    return () => {
      subscription.remove();
      flushDeferredArrayPersistence();
      flushOrdersPersistence();
      flushPendingOrderSyncMarks();
      flushSyncQueuePersistence();
    };
  }, [
    flushDeferredArrayPersistence,
    flushOrdersPersistence,
    flushPendingOrderSyncMarks,
    flushSyncQueuePersistence,
  ]);

  const releaseOrderBuildLock = useCallback(() => {
    isBuildingOrderRef.current = false;
  }, []);

  const markOrderSynced = useCallback((identity: OrderIdentity) => {
    // Do not defer the acknowledgement until the cashier leaves POS.
    applyOrderSyncMarks(new Set([orderKey(identity)]));
  }, [applyOrderSyncMarks]);

  const applyConfirmedOrderDeletion = useCallback((identities: OrderIdentity[]) => {
    if (identities.length === 0) return;
    const missing = new Set(identities.map(orderKey));
    const allMissing = new Set([...deletedOrderKeysRef.current, ...missing]);
    if (allMissing.size !== deletedOrderKeysRef.current.size) {
      deletedOrderKeysRef.current = allMissing;
      setDeletedOrderKeys(allMissing);
    }
    setOrders((previous) => {
      const next = removeConfirmedOrders(previous, missing);
      if (next !== previous) persistOrders(next);
      return next;
    });
    reportOrdersSyncVersionRef.current++;
    setReportOrders((previous) => removeConfirmedOrders(previous, missing));
    setRemoteOrders((previous) => removeConfirmedOrders(previous, missing));
    setQueue((previous) => {
      const next = removeAcknowledgedOrderJobs(previous, missing);
      if (next !== previous) persistSyncQueue(next);
      return next;
    });
    const activeStore = orderSnapshotRef.current.storeId;
    setSelectedOrderInvoice((previous) =>
      previous && missing.has(orderKey({ storeId: activeStore, clientOrderId: previous.clientOrderId }))
        ? null : previous,
    );
    // Historical settlement totals stay unchanged; close any stale open detail.
    setSelectedSettlementDetail(null);
    const affectedStores = new Set(identities.map((identity) => identity.storeId));
    const timestamps = { ...refreshTimestampsRef.current };
    for (const key of Object.keys(timestamps)) {
      if (key.startsWith("dashboard:") || [...affectedStores].some((storeId) =>
        key === `orders:${storeId}` || key === `settlement:${storeId}` ||
        key.startsWith(`product-sales:${storeId}:`))) {
        delete timestamps[key];
      }
    }
    refreshTimestampsRef.current = timestamps;
    void saveObject(STORAGE_KEYS.refreshTimestamps, timestamps);
  }, [persistOrders, persistSyncQueue]);

  const reconcileKnownOrderCache = useCallback(async (token: string, storeId: string) => {
    const initial = orderSnapshotRef.current;
    if (!initial.ready || !initial.online || initial.token !== token ||
        initial.storeId !== storeId || !storeId) return false;
    const requestKey = JSON.stringify([token, storeId]);
    if (orderReconcileInFlightRef.current.has(requestKey)) return false;
    orderReconcileInFlightRef.current.add(requestKey);
    let changed = false;
    try {
      // Only orders previously acknowledged by the server are deletion candidates.
      const ids = knownOrderIds(storeId, initial.orders, initial.remoteOrders)
        .filter((clientOrderId) => !deletedOrderKeysRef.current.has(orderKey({ storeId, clientOrderId })));
      for (let offset = 0; offset < ids.length; offset += ORDER_CHECK_BATCH) {
        const batch = ids.slice(offset, offset + ORDER_CHECK_BATCH);
        const response = await reconcileOrders(token, storeId, batch);
        const current = orderSnapshotRef.current;
        if (current.token !== token || current.storeId !== storeId || !current.online) break;
        const missing = confirmedMissing(storeId, batch, response)
          .map((clientOrderId) => ({ storeId, clientOrderId }));
        // Durable evidence is saved before removing cache or pending replay jobs.
        for (const identity of missing) await orderReceipts.record(identity, "missing");
        if (missing.length) {
          applyConfirmedOrderDeletion(missing);
          changed = true;
        }
      }
      return changed;
    } catch {
      // Network, authorization, old server and malformed responses are not deletions.
      return changed;
    } finally {
      orderReconcileInFlightRef.current.delete(requestKey);
    }
  }, [applyConfirmedOrderDeletion, orderReceipts]);

  const submitOrderWithReceipt = useCallback(async (token: string, payload: CreateOrderPayload) => {
    const key = orderKey(payload);
    const result = await deliverOrderWithReceipt(payload, {
      receipts: orderReceipts,
      assertCanSend: () => {
        if (orderSnapshotRef.current.token !== token) throw new ApiError(401, "Session changed.");
      },
      isConfirmedMissing: () => deletedOrderKeysRef.current.has(key),
      isKnownAccepted: () => {
        const snapshot = orderSnapshotRef.current;
        return snapshot.orders.some((row) => row.synced === true && orderKey(row) === key) ||
          snapshot.remoteOrders.some((row) => orderKey(row) === key);
      },
      send: () => postOrder(token, payload),
    });
    if (result.kind === "missing") {
      applyConfirmedOrderDeletion([payload]);
      return undefined;
    }
    markOrderSynced(payload);
    return result.order;
  }, [applyConfirmedOrderDeletion, markOrderSynced, orderReceipts]);

  return {
    flushPendingOrderSyncMarks, releaseOrderBuildLock, reconcileKnownOrderCache, 
    submitOrderWithReceipt, 
  };
}
