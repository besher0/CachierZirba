import { useCallback, useMemo } from "react";
import { ApiDailySettlement, ApiExpense, ApiInventoryAdjustment, ApiInventoryDestruction, ApiOrder, ApiPurchase, Employee, LocalDailySettlement, LocalExpense, LocalInventoryAdjustment, LocalInventoryDestruction, LocalOrder, LocalPurchase, SyncJob } from "../types";
import { orderKey } from "./orderDeletionSync";
import { ExpenseCategoryOption, ExpenseRow, OrderHistoryRow, PurchaseRow, SettlementHistoryRow, mapApiExpenseToRow, mapApiOrderToRow, mapApiPurchaseToRow, mapApiSettlementToRow, mapLocalExpenseToRow, mapLocalOrderToRow, mapLocalPurchaseToRow, mapLocalSettlementToRow, mergeExpenseCategoryOptions, normalizeExpenseCategoryValue, toExpenseCategoryFallbackLabel } from "../support/appSupport";

interface UseMergedHistoryInput {
  selectedStoreId: string;
  inventoryAdjustments: LocalInventoryAdjustment[];
  inventoryDestructions: LocalInventoryDestruction[];
  queue: SyncJob[];
  remoteOrders: ApiOrder[];
  deletedOrderKeys: ReadonlySet<string>;
  remoteSettlements: ApiDailySettlement[];
  remoteExpenses: ApiExpense[];
  remotePurchases: ApiPurchase[];
  remoteInventoryAdjustments: ApiInventoryAdjustment[];
  remoteInventoryDestructions: ApiInventoryDestruction[];
  expenseCategoryOptions: ExpenseCategoryOption[];
  selectedStoreOrders: LocalOrder[];
  selectedStoreSettlements: LocalDailySettlement[];
  selectedStoreExpenses: LocalExpense[];
  selectedStorePurchases: LocalPurchase[];
  selectedStoreEmployees: Employee[];
  shouldComputePurchaseReports: boolean;
  shouldComputeExpenseReports: boolean;
  shouldComputeSettlementReports: boolean;
}

export function useMergedHistory(input: UseMergedHistoryInput) {
  const {
    selectedStoreId, inventoryAdjustments, inventoryDestructions, queue, remoteOrders, 
    deletedOrderKeys, remoteSettlements, remoteExpenses, remotePurchases, remoteInventoryAdjustments, 
    remoteInventoryDestructions, expenseCategoryOptions, selectedStoreOrders, selectedStoreSettlements, 
    selectedStoreExpenses, selectedStorePurchases, selectedStoreEmployees, 
    shouldComputePurchaseReports, shouldComputeExpenseReports, shouldComputeSettlementReports, 
  } = input;

  const allMergedOrderRows = useMemo(() => {
    const rows = new Map<string, OrderHistoryRow>();

    remoteOrders
      .filter((item) => item.storeId === selectedStoreId && !deletedOrderKeys.has(orderKey(item)))
      .forEach((item) => rows.set(item.clientOrderId, mapApiOrderToRow(item)));

    selectedStoreOrders.forEach((item) => {
      if (!rows.has(item.clientOrderId)) {
        rows.set(item.clientOrderId, mapLocalOrderToRow(item));
      }
    });

    return Array.from(rows.values()).sort((a, b) =>
      b.orderedAt.localeCompare(a.orderedAt),
    );
  }, [deletedOrderKeys, remoteOrders, selectedStoreId, selectedStoreOrders]);

  const mergedOrderRows = useMemo(
    () => allMergedOrderRows,
    [allMergedOrderRows],
  );

  const lastTwoCompletedSalesOrders = useMemo(
    () =>
      allMergedOrderRows
        .filter((order) => order.status === "COMPLETED")
        .slice(0, 2)
        .map((order) => ({
          clientOrderId: order.clientOrderId,
          total: order.total,
          orderedAt: order.orderedAt,
        })),
    [allMergedOrderRows],
  );

  const mergedSettlementRows = useMemo(() => {
    const rows = new Map<string, SettlementHistoryRow>();

    remoteSettlements
      .filter((item) => item.storeId === selectedStoreId)
      .forEach((item) =>
        rows.set(item.businessDate, mapApiSettlementToRow(item)),
      );

    selectedStoreSettlements.forEach((item) => {
      if (!rows.has(item.businessDate)) {
        rows.set(item.businessDate, mapLocalSettlementToRow(item));
      }
    });

    return Array.from(rows.values()).sort((a, b) =>
      b.businessDate.localeCompare(a.businessDate),
    );
  }, [remoteSettlements, selectedStoreId, selectedStoreSettlements]);

  const pendingExpenseDeletes = useMemo(
    () =>
      new Set(
        queue
          .filter(
            (job) =>
              (job.entity ?? job.type) === "EXPENSE" && job.action === "DELETE",
          )
          .map((job) => job.referenceId),
      ),
    [queue],
  );

  const pendingPurchaseDeletes = useMemo(
    () =>
      new Set(
        queue
          .filter(
            (job) =>
              (job.entity ?? job.type) === "PURCHASE" &&
              job.action === "DELETE",
          )
          .map((job) => job.referenceId),
      ),
    [queue],
  );

  const mergedExpenseRows = useMemo(() => {
    if (!shouldComputeExpenseReports) {
      return [];
    }

    const rows = new Map<string, ExpenseRow>();

    remoteExpenses
      .filter((item) => item.storeId === selectedStoreId)
      .forEach((item) => {
        if (!pendingExpenseDeletes.has(item.clientExpenseId)) {
          rows.set(item.clientExpenseId, mapApiExpenseToRow(item));
        }
      });

    selectedStoreExpenses.forEach((item) =>
      rows.set(item.clientExpenseId, mapLocalExpenseToRow(item)),
    );

    return Array.from(rows.values()).sort((a, b) =>
      b.expenseDate.localeCompare(a.expenseDate),
    );
  }, [
    pendingExpenseDeletes,
    remoteExpenses,
    selectedStoreExpenses,
    selectedStoreId,
    shouldComputeExpenseReports,
  ]);

  const effectiveExpenseCategoryOptions = useMemo(() => {
    const fromRecords = mergedExpenseRows.map((item) => ({
      value: normalizeExpenseCategoryValue(item.category),
      label: toExpenseCategoryFallbackLabel(item.category),
    }));

    return mergeExpenseCategoryOptions([
      ...expenseCategoryOptions,
      ...fromRecords,
    ]);
  }, [expenseCategoryOptions, mergedExpenseRows]);

  const expenseCategoryLabelMap = useMemo(
    () =>
      new Map(
        effectiveExpenseCategoryOptions.map((option) => [
          normalizeExpenseCategoryValue(option.value),
          option.label,
        ]),
      ),
    [effectiveExpenseCategoryOptions],
  );

  const toExpenseCategoryLabel = useCallback(
    (category: string): string =>
      expenseCategoryLabelMap.get(normalizeExpenseCategoryValue(category)) ??
      toExpenseCategoryFallbackLabel(category),
    [expenseCategoryLabelMap],
  );

  const mergedPurchaseRows = useMemo(() => {
    if (!shouldComputePurchaseReports) {
      return [];
    }

    const rows = new Map<string, PurchaseRow>();

    remotePurchases
      .filter((item) => item.storeId === selectedStoreId)
      .forEach((item) => {
        if (!pendingPurchaseDeletes.has(item.clientPurchaseId)) {
          rows.set(item.clientPurchaseId, mapApiPurchaseToRow(item));
        }
      });

    selectedStorePurchases.forEach((item) =>
      rows.set(item.clientPurchaseId, mapLocalPurchaseToRow(item)),
    );

    return Array.from(rows.values()).sort((a, b) =>
      b.purchaseDate.localeCompare(a.purchaseDate),
    );
  }, [
    pendingPurchaseDeletes,
    remotePurchases,
    selectedStoreId,
    selectedStorePurchases,
    shouldComputePurchaseReports,
  ]);

  const employeeNameById = useMemo(
    () => new Map(selectedStoreEmployees.map((employee) => [employee.id, employee.name])),
    [selectedStoreEmployees],
  );

  const settlementArchiveRows = useMemo(
    () => {
      if (!shouldComputeSettlementReports) {
        return [];
      }

      return mergedSettlementRows.map((settlement) => {
        return {
          ...settlement,
          ordersCount: settlement.ordersCount ?? 0,
          salesAmount: settlement.salesAmount ?? 0,
          refundAmount: settlement.refundAmount ?? 0,
          expensesCount: settlement.expensesCount ?? 0,
          expensesAmount: settlement.expensesAmount ?? 0,
          purchasesCount: settlement.purchasesCount ?? 0,
          purchasesAmount: settlement.purchasesAmount ?? 0,
          tawasiAmount: settlement.tawasiAmount ?? 0,
          paymentsAmount: settlement.paymentsAmount ?? 0,
          withdrawalsCount: settlement.withdrawalsCount ?? 0,
          withdrawalsAmount: settlement.employeeWithdrawalsAmount ?? 0,
        };
      });
    },
    [
      mergedSettlementRows,
      shouldComputeSettlementReports,
    ],
  );

  const mergedInventoryAdjustments = useMemo(() => {
    if (!shouldComputePurchaseReports) {
      return [];
    }

    const rows = new Map<
      string,
      ApiInventoryAdjustment | LocalInventoryAdjustment
    >();

    remoteInventoryAdjustments
      .filter((item) => item.storeId === selectedStoreId)
      .forEach((item) => rows.set(item.clientAdjustmentId, item));
    inventoryAdjustments
      .filter(
        (item) =>
          item.storeId === selectedStoreId && item.synced !== true,
      )
      .forEach((item) => rows.set(item.clientAdjustmentId, item));

    return Array.from(rows.values()).sort((a, b) =>
      b.adjustedAt.localeCompare(a.adjustedAt),
    );
  }, [
    inventoryAdjustments,
    remoteInventoryAdjustments,
    selectedStoreId,
    shouldComputePurchaseReports,
  ]);

  const latestInventoryAdjustmentByProduct = useMemo(() => {
    const latest = new Map<
      string,
      ApiInventoryAdjustment | LocalInventoryAdjustment
    >();

    mergedInventoryAdjustments.forEach((item) => {
      if (!latest.has(item.productClientId)) {
        latest.set(item.productClientId, item);
      }
    });

    return latest;
  }, [mergedInventoryAdjustments]);

  const mergedInventoryDestructions = useMemo(() => {
    if (!shouldComputePurchaseReports) {
      return [];
    }

    const rows = new Map<
      string,
      ApiInventoryDestruction | LocalInventoryDestruction
    >();

    remoteInventoryDestructions
      .filter((item) => item.storeId === selectedStoreId)
      .forEach((item) => rows.set(item.clientDestructionId, item));
    inventoryDestructions
      .filter(
        (item) => item.storeId === selectedStoreId && item.synced !== true,
      )
      .forEach((item) => rows.set(item.clientDestructionId, item));

    return Array.from(rows.values()).sort((a, b) =>
      b.destroyedAt.localeCompare(a.destroyedAt),
    );
  }, [
    inventoryDestructions,
    remoteInventoryDestructions,
    selectedStoreId,
    shouldComputePurchaseReports,
  ]);

  return {
    allMergedOrderRows, mergedOrderRows, lastTwoCompletedSalesOrders, mergedSettlementRows, 
    mergedExpenseRows, effectiveExpenseCategoryOptions, toExpenseCategoryLabel, mergedPurchaseRows, 
    employeeNameById, settlementArchiveRows, latestInventoryAdjustmentByProduct, 
    mergedInventoryDestructions, 
  };
}
