import { useCallback } from "react";
import { fetchEmployeeWithdrawals, fetchExpenses, fetchOrders, fetchPurchases } from "../services/api";
import { EmployeeWithdrawalEntry } from "../types";
import { removeConfirmedOrders } from "./orderDeletionSync";
import { ExpenseRow, OrderHistoryRow, ProductSalesSummaryRow, PurchaseRow, SettlementDayDetail, SettlementHistoryRow, getEarliestIsoTimestamp, mapApiExpenseToRow, mapApiOrderToRow, mapApiPurchaseToRow, normalizeIsoTimestamp } from "../support/appSupport";
import { SETTLEMENT_CYCLE_PAGE_LIMIT, fetchAllListPages, toBusinessDateFromTimestamp } from "./controllerShared";

interface UseSettlementDetailsInput {
  isOnline: boolean;
  setStatusMessage: React.Dispatch<React.SetStateAction<string>>;
  selectedStoreId: string;
  deletedOrderKeysRef: React.RefObject<ReadonlySet<string>>;
  setSelectedSettlementDetail: React.Dispatch<React.SetStateAction<SettlementDayDetail | null>>;
  authToken: string;
  mergedSettlementRows: SettlementHistoryRow[];
  employeeNameById: Map<string, string>;
  buildProductSalesSummaryRowsForOrders: (sourceOrders: OrderHistoryRow[]) => ProductSalesSummaryRow[];
}

export function useSettlementDetails(input: UseSettlementDetailsInput) {
  const {
    isOnline, setStatusMessage, selectedStoreId, deletedOrderKeysRef, setSelectedSettlementDetail, 
    authToken, mergedSettlementRows, employeeNameById, buildProductSalesSummaryRowsForOrders, 
  } = input;

  const openSettlementDetails = useCallback(
    async (settlement: SettlementHistoryRow) => {
      const chronologicalSettlements = [...mergedSettlementRows].sort((a, b) =>
        a.businessDate.localeCompare(b.businessDate),
      );
      const settlementIndex = chronologicalSettlements.findIndex(
        (item) => item.clientClosureId === settlement.clientClosureId,
      );
      const previousSettlement =
        settlementIndex > 0 ? chronologicalSettlements[settlementIndex - 1] : null;
      const cycleStartedAt =
        normalizeIsoTimestamp(settlement.cycleStartedAt) ??
        normalizeIsoTimestamp(previousSettlement?.syncedAt);
      const cycleEndedAt = normalizeIsoTimestamp(settlement.syncedAt);

      const isInCycle = (recordDate: string, occurredAt: string) => {
        const normalizedOccurredAt = normalizeIsoTimestamp(occurredAt);
        if (normalizedOccurredAt && cycleEndedAt) {
          return (
            normalizedOccurredAt <= cycleEndedAt &&
            (!cycleStartedAt || normalizedOccurredAt > cycleStartedAt)
          );
        }

        if (previousSettlement) {
          return (
            recordDate > previousSettlement.businessDate &&
            recordDate <= settlement.businessDate
          );
        }

        return recordDate <= settlement.businessDate;
      };

      const showSettlementDetail = ({
        orders,
        expenses,
        purchases,
        withdrawals,
      }: {
        orders: OrderHistoryRow[];
        expenses: ExpenseRow[];
        purchases: PurchaseRow[];
        withdrawals: EmployeeWithdrawalEntry[];
      }) => {
        const dayWithdrawals = withdrawals.map((item) => ({
          ...item,
          employeeName: employeeNameById.get(item.employeeId) ?? item.employeeId,
        }));
        const productSalesRows = buildProductSalesSummaryRowsForOrders(orders);
        const computedSalesAmount = Number(
          orders
            .filter((item) => item.status === "COMPLETED")
            .reduce((sum, item) => sum + item.total, 0)
            .toFixed(2),
        );
        const computedRefundAmount = Number(
          orders
            .filter((item) => item.status === "REFUNDED")
            .reduce((sum, item) => sum + item.total, 0)
            .toFixed(2),
        );
        const salesAmount = settlement.salesAmount ?? computedSalesAmount;
        const refundAmount = settlement.refundAmount ?? computedRefundAmount;
        const netSalesAmount = Number((salesAmount - refundAmount).toFixed(2));
        const computedExpensesAmount = Number(
          expenses.reduce((sum, item) => sum + item.amount, 0).toFixed(2),
        );
        const computedPurchasesAmount = Number(
          purchases.reduce((sum, item) => sum + item.totalCost, 0).toFixed(2),
        );
        const computedTawasiAmount = Number(
          purchases
            .filter((item) => item.purchaseKind === "TAWASI")
            .reduce((sum, item) => sum + item.totalCost, 0)
            .toFixed(2),
        );
        const computedWithdrawalsAmount = Number(
          dayWithdrawals.reduce((sum, item) => sum + item.amount, 0).toFixed(2),
        );
        const expensesAmount = settlement.expensesAmount ?? computedExpensesAmount;
        const purchasesAmount =
          settlement.purchasesAmount ?? computedPurchasesAmount;
        const tawasiAmount = settlement.tawasiAmount ?? computedTawasiAmount;
        const withdrawalsAmount =
          settlement.employeeWithdrawalsAmount ?? computedWithdrawalsAmount;
        const expectedBeforeDistributionAmount = Number(
          (settlement.expectedRevenue ?? 0).toFixed(2),
        );
        const distributedAmount = Number(
          (settlement.cashBoxAmount + settlement.sharesAmount).toFixed(2),
        );
        const expectedRemainingAmount = Number(
          Math.max(
            expectedBeforeDistributionAmount - distributedAmount,
            0,
          ).toFixed(2),
        );
        const inferredCarryInAmount = Number(
          (
            expectedBeforeDistributionAmount -
            (netSalesAmount -
              expensesAmount -
              purchasesAmount -
              withdrawalsAmount)
          ).toFixed(2),
        );
        const carryInAmount =
          settlement.carryInAmount > 0
            ? settlement.carryInAmount
            : inferredCarryInAmount;
        const actualRemainingAmount = Number(
          settlement.actualRemainingAmount.toFixed(2),
        );
        const differenceAmount = Number(
          (
            actualRemainingAmount - expectedBeforeDistributionAmount
          ).toFixed(2),
        );

        setSelectedSettlementDetail({
          businessDate: settlement.businessDate,
          orders,
          expenses,
          purchases,
          withdrawals: dayWithdrawals,
          note: settlement.note,
          salesAmount: Number(salesAmount.toFixed(2)),
          refundAmount: Number(refundAmount.toFixed(2)),
          netSalesAmount,
          expensesAmount,
          purchasesAmount,
          tawasiAmount,
          withdrawalsAmount,
          productSalesSummaryRows: productSalesRows,
          carryInAmount,
          expectedBeforeDistributionAmount,
          distributedAmount,
          expectedRemainingAmount,
          actualRemainingAmount,
          differenceAmount,
          sharesAmount: Number(settlement.sharesAmount.toFixed(2)),
          cashBoxAmount: Number(settlement.cashBoxAmount.toFixed(2)),
        });
      };

      showSettlementDetail({
        orders: [],
        expenses: [],
        purchases: [],
        withdrawals: [],
      });

      if (!authToken || !selectedStoreId || !isOnline || !cycleEndedAt) {
        return;
      }

      try {
        const cycleFromDate = cycleStartedAt
          ? toBusinessDateFromTimestamp(cycleStartedAt)
          : undefined;
        const [orderData, expenseData, purchaseData, withdrawalData] =
          await Promise.all([
            fetchAllListPages((offset) =>
              fetchOrders(authToken, {
                storeId: selectedStoreId,
                from: cycleStartedAt ?? undefined,
                to: cycleEndedAt,
                limit: SETTLEMENT_CYCLE_PAGE_LIMIT,
                offset,
              }),
            ),
            fetchAllListPages((offset) =>
              fetchExpenses(authToken, {
                storeId: selectedStoreId,
                ...(previousSettlement
                  ? { cycleStartClosureId: previousSettlement.clientClosureId }
                  : { unanchoredCycle: true }),
                to: settlement.businessDate,
                limit: SETTLEMENT_CYCLE_PAGE_LIMIT,
                offset,
              }),
            ),
            fetchAllListPages((offset) =>
              fetchPurchases(authToken, {
                storeId: selectedStoreId,
                from: cycleFromDate,
                to: settlement.businessDate,
                limit: SETTLEMENT_CYCLE_PAGE_LIMIT,
                offset,
              }),
            ),
            fetchAllListPages((offset) =>
              fetchEmployeeWithdrawals(authToken, {
                storeId: selectedStoreId,
                from: cycleStartedAt ?? undefined,
                to: cycleEndedAt,
                limit: SETTLEMENT_CYCLE_PAGE_LIMIT,
                offset,
              }),
            ),
          ]);

        const orders = removeConfirmedOrders(orderData, deletedOrderKeysRef.current)
          .map(mapApiOrderToRow)
          .filter((item) =>
            isInCycle(toBusinessDateFromTimestamp(item.orderedAt), item.orderedAt),
          );
        const expenses = expenseData
          .map(mapApiExpenseToRow)
          .filter((item) => isInCycle(item.expenseDate, item.occurredAt));
        const purchases = purchaseData
          .map(mapApiPurchaseToRow)
          .filter((item) => isInCycle(item.purchaseDate, item.occurredAt));
        const withdrawals = withdrawalData
          .map((item): EmployeeWithdrawalEntry => ({
            id: item.clientWithdrawalId,
            employeeId: item.employeeClientId,
            storeId: item.storeId,
            amount: item.amount,
            withdrawalDate: item.withdrawalDate,
            note: item.note,
            createdAt:
              getEarliestIsoTimestamp(item.syncedAt, item.createdAt) ??
              item.createdAt,
            synced: true,
          }))
          .filter((item) => isInCycle(item.withdrawalDate, item.createdAt));

        showSettlementDetail({ orders, expenses, purchases, withdrawals });
      } catch {
        setStatusMessage("تعذر تحميل تفاصيل هذه التسوية حالياً.");
      }
    },
    [
      authToken,
      buildProductSalesSummaryRowsForOrders,
      employeeNameById,
      isOnline,
      mergedSettlementRows,
      selectedStoreId,
    ],
  );

  return {
    openSettlementDetails, 
  };
}
