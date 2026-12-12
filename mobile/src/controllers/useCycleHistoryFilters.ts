import { useCallback, useMemo } from "react";
import type { AppScreenKey, EmployeeWithdrawalEntry, ExpenseCategory } from "../types";
import type { ExpenseRow, OrderHistoryRow, PurchaseRow } from "../support/appSupport";
import { toBusinessDateFromTimestamp } from "./controllerShared";
import { filterExpenseRows, isSettlementCycleExpense, isSettlementCycleRecord } from "./reportFilters";

interface CycleHistoryInput {
  settlementCycleStartIso: string | null;
  todayDate: string;
  settlementCycleStartClosureId: string | null;
  shouldComputeSettlementReports: boolean;
  allMergedOrderRows: OrderHistoryRow[];
  mergedExpenseRows: ExpenseRow[];
  mergedPurchaseRows: PurchaseRow[];
  selectedStoreWithdrawals: EmployeeWithdrawalEntry[];
  heavyReportScreen: AppScreenKey;
  expenseFilterCategory: ExpenseCategory | "ALL";
  expenseFilterFrom: string;
  expenseFilterTo: string;
  expenseFilterText: string;
}

export function useCycleHistoryFilters(input: CycleHistoryInput) {
  const {
    settlementCycleStartIso, todayDate, settlementCycleStartClosureId, shouldComputeSettlementReports,
    allMergedOrderRows, mergedExpenseRows, mergedPurchaseRows, selectedStoreWithdrawals,
    heavyReportScreen, expenseFilterCategory, expenseFilterFrom, expenseFilterTo, expenseFilterText,
  } = input;

  const isInCurrentSettlementCycle = useCallback(
    (recordDate: string, occurredAt: string) => {
      return isSettlementCycleRecord(recordDate, occurredAt, settlementCycleStartIso, todayDate);
    },
    [settlementCycleStartIso, todayDate],
  );

  const ordersInCurrentCycle = useMemo(
    () => {
      if (!shouldComputeSettlementReports) {
        return [];
      }

      return allMergedOrderRows.filter((item) =>
        isInCurrentSettlementCycle(
          toBusinessDateFromTimestamp(item.orderedAt),
          item.orderedAt,
        ),
      );
    },
    [
      allMergedOrderRows,
      isInCurrentSettlementCycle,
      shouldComputeSettlementReports,
    ],
  );

  const expensesInCurrentCycle = useMemo(
    () => {
      if (!shouldComputeSettlementReports) {
        return [];
      }

      return mergedExpenseRows.filter((item) =>
        isSettlementCycleExpense(item, settlementCycleStartClosureId, isInCurrentSettlementCycle),
      );
    },
    [
      isInCurrentSettlementCycle,
      mergedExpenseRows,
      settlementCycleStartClosureId,
      shouldComputeSettlementReports,
    ],
  );

  const purchasesInCurrentCycle = useMemo(
    () => {
      if (!shouldComputeSettlementReports) {
        return [];
      }

      return mergedPurchaseRows.filter((item) =>
        isInCurrentSettlementCycle(item.purchaseDate, item.occurredAt),
      );
    },
    [
      isInCurrentSettlementCycle,
      mergedPurchaseRows,
      shouldComputeSettlementReports,
    ],
  );

  const withdrawalsInCurrentCycle = useMemo(
    () => {
      if (!shouldComputeSettlementReports) {
        return [];
      }

      return selectedStoreWithdrawals.filter((item) =>
        isInCurrentSettlementCycle(item.withdrawalDate, item.createdAt),
      );
    },
    [
      isInCurrentSettlementCycle,
      selectedStoreWithdrawals,
      shouldComputeSettlementReports,
    ],
  );

  const filteredExpenseRows = useMemo(
    () => {
      if (heavyReportScreen !== "expenses") {
        return [];
      }

      return filterExpenseRows(mergedExpenseRows, {
        category: expenseFilterCategory, from: expenseFilterFrom, to: expenseFilterTo, text: expenseFilterText,
      });
    },
    [
      expenseFilterCategory,
      expenseFilterFrom,
      expenseFilterText,
      expenseFilterTo,
      heavyReportScreen,
      mergedExpenseRows,
    ],
  );

  return {
    isInCurrentSettlementCycle, ordersInCurrentCycle, expensesInCurrentCycle,
    purchasesInCurrentCycle, withdrawalsInCurrentCycle, filteredExpenseRows,
  };
}
