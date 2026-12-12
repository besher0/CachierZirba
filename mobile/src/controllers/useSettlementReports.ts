import { useMemo } from "react";
import { Employee, EmployeeAbsenceEntry, EmployeeWeeklySnapshot, EmployeeWithdrawalEntry } from "../types";
import { buildPieceStockAuditRows, getActualSettlementCarryForwardAmount, getAuditNetSalesAmount, getSettlementDifferenceAmount, getSettlementExpectedRevenueAmount, PieceStockAuditRow } from "../models/settlement";
import { ExpenseRow, OrderHistoryRow, ProductSalesSummaryRow, ProductSupplyRow, PurchaseRow, addDays, dateFromIsoOnly, getWeekEndFromStart, getWeekStartForDay, normalizePayrollWeekStartDay, parseNumberInput, toIsoDateOnly } from "../support/appSupport";
import { DEFAULT_PAYROLL_WEEK_START_DAY } from "./controllerShared";

interface UseSettlementReportsInput {
  cashBoxInput: string;
  sharesInput: string;
  actualRemainingInput: string;
  settlementActualInputs: Record<string, string>;
  isAdmin: boolean;
  compareProductDisplayRows: (a: { productId?: string; name?: string; productName?: string; }, b: { productId?: string; name?: string; productName?: string; }) => number;
  selectedStoreEmployees: Employee[];
  selectedStoreAbsences: EmployeeAbsenceEntry[];
  selectedStoreWithdrawals: EmployeeWithdrawalEntry[];
  todayDate: string;
  shouldComputeSettlementReports: boolean;
  shouldComputeEmployeeReports: boolean;
  carryInAmount: number;
  ordersInCurrentCycle: OrderHistoryRow[];
  expensesInCurrentCycle: ExpenseRow[];
  purchasesInCurrentCycle: PurchaseRow[];
  withdrawalsInCurrentCycle: EmployeeWithdrawalEntry[];
  buildProductSalesSummaryRowsForOrders: (sourceOrders: OrderHistoryRow[]) => ProductSalesSummaryRow[];
  productSupplyRows: ProductSupplyRow[];
}

export function useSettlementReports(input: UseSettlementReportsInput) {
  const {
    cashBoxInput, sharesInput, actualRemainingInput, settlementActualInputs, isAdmin, 
    compareProductDisplayRows, selectedStoreEmployees, selectedStoreAbsences, selectedStoreWithdrawals, 
    todayDate, shouldComputeSettlementReports, shouldComputeEmployeeReports, carryInAmount, 
    ordersInCurrentCycle, expensesInCurrentCycle, purchasesInCurrentCycle, withdrawalsInCurrentCycle, 
    buildProductSalesSummaryRowsForOrders, productSupplyRows, 
  } = input;

  const todaySalesTotal = useMemo(
    () =>
      ordersInCurrentCycle
        .filter((item) => item.status === "COMPLETED")
        .reduce((sum, item) => sum + item.total, 0),
    [ordersInCurrentCycle],
  );

  const todayRefundTotal = useMemo(
    () =>
      ordersInCurrentCycle
        .filter((item) => item.status === "REFUNDED")
        .reduce((sum, item) => sum + item.total, 0),
    [ordersInCurrentCycle],
  );

  const todayNetSales = useMemo(
    () => Number((todaySalesTotal - todayRefundTotal).toFixed(2)),
    [todayRefundTotal, todaySalesTotal],
  );

  const todayExpensesTotal = useMemo(
    () => expensesInCurrentCycle.reduce((sum, item) => sum + item.amount, 0),
    [expensesInCurrentCycle],
  );

  const todayPurchasesTotal = useMemo(
    () =>
      purchasesInCurrentCycle
        .filter((item) => item.purchaseKind !== "STOCK_ONLY")
        .reduce((sum, item) => sum + item.totalCost, 0),
    [purchasesInCurrentCycle],
  );

  const todaySupplyPurchasesTotal = useMemo(
    () =>
      purchasesInCurrentCycle
        .filter((item) => item.purchaseKind === "SUPPLY")
        .reduce((sum, item) => sum + item.totalCost, 0),
    [purchasesInCurrentCycle],
  );

  const todayTawasiTotal = useMemo(
    () =>
      purchasesInCurrentCycle
        .filter((item) => item.purchaseKind === "TAWASI")
        .reduce((sum, item) => sum + item.totalCost, 0),
    [purchasesInCurrentCycle],
  );

  const weekStartDate = useMemo(
    () => getWeekStartForDay(todayDate, DEFAULT_PAYROLL_WEEK_START_DAY),
    [todayDate],
  );
  const weekEndDate = useMemo(
    () => getWeekEndFromStart(weekStartDate),
    [weekStartDate],
  );

  const todayEmployeeWithdrawalsTotal = useMemo(
    () => withdrawalsInCurrentCycle.reduce((sum, item) => sum + item.amount, 0),
    [withdrawalsInCurrentCycle],
  );

  const employeeWeeklySnapshots = useMemo<EmployeeWeeklySnapshot[]>(
    () => {
      if (!shouldComputeEmployeeReports) {
        return [];
      }

      return selectedStoreEmployees.map((employee) => {
        const payrollWeekStartDay = normalizePayrollWeekStartDay(
          employee.payrollWeekStartDay,
        );
        const employeeWeekStartDate = getWeekStartForDay(
          todayDate,
          payrollWeekStartDay,
        );
        const employeeWeekEndDate = getWeekEndFromStart(
          employeeWeekStartDate,
        );
        const employeeAbsenceRows = selectedStoreAbsences.filter(
          (entry) => entry.employeeId === employee.id,
        );
        const employeeWithdrawalRows = selectedStoreWithdrawals.filter(
          (entry) => entry.employeeId === employee.id,
        );
        const summarizeWeek = (startDate: string, endDate: string) => {
          const weekAbsenceDays = new Set(
            employeeAbsenceRows
              .filter(
                (entry) =>
                  entry.absenceDate >= startDate &&
                  entry.absenceDate <= endDate,
              )
              .map((entry) => entry.absenceDate),
          ).size;
          const absenceDays = Math.min(7, weekAbsenceDays);
          const attendanceDays = Math.max(0, 7 - absenceDays);
          const earnedAmount = Number(
            ((attendanceDays / 7) * employee.weeklySalary).toFixed(2),
          );
          const withdrawalsAmount = Number(
            employeeWithdrawalRows
              .filter(
                (entry) =>
                  entry.withdrawalDate >= startDate &&
                  entry.withdrawalDate <= endDate,
              )
              .reduce((sum, entry) => sum + entry.amount, 0)
              .toFixed(2),
          );

          return {
            absenceDays,
            attendanceDays,
            earnedAmount,
            withdrawalsAmount,
          };
        };
        const historicalWithdrawalDates = employeeWithdrawalRows
          .map((entry) => entry.withdrawalDate)
          .filter((withdrawalDate) => withdrawalDate < employeeWeekStartDate)
          .sort();
        let carriedDebtAmount = 0;

        if (historicalWithdrawalDates.length > 0) {
          let cursorStartDate = getWeekStartForDay(
            historicalWithdrawalDates[0],
            payrollWeekStartDay,
          );

          while (cursorStartDate < employeeWeekStartDate) {
            const cursorEndDate = getWeekEndFromStart(cursorStartDate);
            const historicalSummary = summarizeWeek(
              cursorStartDate,
              cursorEndDate,
            );
            const historicalBalance = Number(
              (
                historicalSummary.earnedAmount -
                historicalSummary.withdrawalsAmount -
                carriedDebtAmount
              ).toFixed(2),
            );
            carriedDebtAmount =
              historicalBalance < 0 ? Number((-historicalBalance).toFixed(2)) : 0;
            cursorStartDate = toIsoDateOnly(
              addDays(dateFromIsoOnly(cursorStartDate), 7),
            );
          }
        }

        const currentSummary = summarizeWeek(
          employeeWeekStartDate,
          employeeWeekEndDate,
        );
        const balance = Number(
          (
            currentSummary.earnedAmount -
            currentSummary.withdrawalsAmount -
            carriedDebtAmount
          ).toFixed(2),
        );

        return {
          employeeId: employee.id,
          employeeName: employee.name,
          weekStartDate: employeeWeekStartDate,
          weekEndDate: employeeWeekEndDate,
          weeklySalary: employee.weeklySalary,
          payrollWeekStartDay,
          absenceDays: currentSummary.absenceDays,
          attendanceDays: currentSummary.attendanceDays,
          earnedAmount: currentSummary.earnedAmount,
          carriedDebtAmount,
          withdrawalsAmount: currentSummary.withdrawalsAmount,
          balance,
        };
      });
    },
    [
      selectedStoreAbsences,
      selectedStoreEmployees,
      selectedStoreWithdrawals,
      shouldComputeEmployeeReports,
      todayDate,
    ],
  );

  const todayExpectedRemaining = useMemo(
    () =>
      Number(
        (
          todayNetSales -
          todayExpensesTotal -
          todayPurchasesTotal -
          todayEmployeeWithdrawalsTotal +
          carryInAmount
        ).toFixed(2),
      ),
    [
      carryInAmount,
      todayEmployeeWithdrawalsTotal,
      todayExpensesTotal,
      todayNetSales,
      todayPurchasesTotal,
    ],
  );

  const settlementDistributedAmount = useMemo(
    () =>
      Number(
        (
          parseNumberInput(cashBoxInput) + parseNumberInput(sharesInput)
        ).toFixed(2),
      ),
    [cashBoxInput, sharesInput],
  );

  const settlementActualRemainingAmount = useMemo(
    () => Number(parseNumberInput(actualRemainingInput).toFixed(2)),
    [actualRemainingInput],
  );

  const settlementCarryForwardAmount = useMemo(
    () =>
      getActualSettlementCarryForwardAmount(
        settlementActualRemainingAmount,
        parseNumberInput(cashBoxInput),
        parseNumberInput(sharesInput),
      ),
    [cashBoxInput, settlementActualRemainingAmount, sharesInput],
  );

  const settlementOverDistributedAmount = useMemo(
    () =>
      Number(
        Math.max(
          settlementDistributedAmount - settlementActualRemainingAmount,
          0,
        ).toFixed(2),
      ),
    [settlementActualRemainingAmount, settlementDistributedAmount],
  );

  const productSalesSummaryRows = useMemo<ProductSalesSummaryRow[]>(
    () => {
      if (!shouldComputeSettlementReports) {
        return [];
      }

      return buildProductSalesSummaryRowsForOrders(ordersInCurrentCycle);
    },
    [
      buildProductSalesSummaryRowsForOrders,
      ordersInCurrentCycle,
      shouldComputeSettlementReports,
    ],
  );

  const pieceStockAuditRows = useMemo<PieceStockAuditRow[]>(
    () => {
      if (!shouldComputeSettlementReports) {
        return [];
      }

      return buildPieceStockAuditRows(
        productSupplyRows,
        settlementActualInputs,
        parseNumberInput,
      );
    },
    [
      productSupplyRows,
      settlementActualInputs,
      shouldComputeSettlementReports,
    ],
  );

  const financialStockAuditRows = useMemo(
    () => (isAdmin ? [] : pieceStockAuditRows),
    [isAdmin, pieceStockAuditRows],
  );

  const auditNetSalesAmount = useMemo(
    () => getAuditNetSalesAmount(financialStockAuditRows),
    [financialStockAuditRows],
  );

  const auditSalesAmount = useMemo(
    () =>
      Number(
        financialStockAuditRows
          .filter((row) => row.diffQty !== null && row.diffQty < 0)
          .reduce((sum, row) => sum + Math.max(row.adjustmentAmount ?? 0, 0), 0)
          .toFixed(2),
      ),
    [financialStockAuditRows],
  );

  const auditRefundAmount = useMemo(
    () =>
      Number(
        financialStockAuditRows
          .filter((row) => row.diffQty !== null && row.diffQty > 0)
          .reduce((sum, row) => sum + Math.abs(row.adjustmentAmount ?? 0), 0)
          .toFixed(2),
      ),
    [financialStockAuditRows],
  );

  const settlementSalesTotalWithAudit = useMemo(
    () => Number((todaySalesTotal + auditSalesAmount).toFixed(2)),
    [auditSalesAmount, todaySalesTotal],
  );

  const settlementRefundTotalWithAudit = useMemo(
    () => Number((todayRefundTotal + auditRefundAmount).toFixed(2)),
    [auditRefundAmount, todayRefundTotal],
  );

  const settlementNetSalesWithAudit = useMemo(
    () =>
      Number(
        (
          settlementSalesTotalWithAudit - settlementRefundTotalWithAudit
        ).toFixed(2),
      ),
    [settlementRefundTotalWithAudit, settlementSalesTotalWithAudit],
  );

  const settlementProductSalesSummaryRows = useMemo<ProductSalesSummaryRow[]>(
    () => {
      if (!shouldComputeSettlementReports) {
        return [];
      }

      const byProduct = new Map<string, ProductSalesSummaryRow>();

      productSalesSummaryRows.forEach((row) => {
        byProduct.set(row.productId, { ...row });
      });

      financialStockAuditRows.forEach((row) => {
        if (row.diffQty === null || row.diffQty === 0) {
          return;
        }

        const quantity = Math.abs(row.diffQty);
        const amount = Number((quantity * row.unitPrice).toFixed(2));
        const base = byProduct.get(row.productId) ?? {
          productId: row.productId,
          name: row.productName,
          unitType: "PIECE",
          soldQty: 0,
          refundedQty: 0,
          netQty: 0,
          netAmount: 0,
        };

        if (row.diffQty < 0) {
          base.soldQty += quantity;
          base.netQty += quantity;
          base.netAmount += amount;
        } else {
          base.refundedQty += quantity;
          base.netQty -= quantity;
          base.netAmount -= amount;
        }

        byProduct.set(row.productId, base);
      });

      return Array.from(byProduct.values())
        .map((row) => ({
          ...row,
          soldQty: Number(row.soldQty.toFixed(3)),
          refundedQty: Number(row.refundedQty.toFixed(3)),
          netQty: Number(row.netQty.toFixed(3)),
          netAmount: Number(row.netAmount.toFixed(2)),
        }))
        .sort(compareProductDisplayRows);
    },
    [
      compareProductDisplayRows,
      financialStockAuditRows,
      productSalesSummaryRows,
      shouldComputeSettlementReports,
    ],
  );

  const settlementExpectedRevenueAmount = useMemo(
    () =>
      getSettlementExpectedRevenueAmount(
        todayExpectedRemaining,
        auditNetSalesAmount,
      ),
    [auditNetSalesAmount, todayExpectedRemaining],
  );

  const settlementDifferenceAmount = useMemo(
    () =>
      getSettlementDifferenceAmount(
        settlementActualRemainingAmount,
        settlementExpectedRevenueAmount,
      ),
    [settlementActualRemainingAmount, settlementExpectedRevenueAmount],
  );

  return {
    todaySalesTotal, todayRefundTotal, todayNetSales, todayExpensesTotal, todayPurchasesTotal, 
    todaySupplyPurchasesTotal, todayTawasiTotal, weekStartDate, weekEndDate, 
    todayEmployeeWithdrawalsTotal, employeeWeeklySnapshots, todayExpectedRemaining, 
    settlementCarryForwardAmount, settlementOverDistributedAmount, productSalesSummaryRows, 
    pieceStockAuditRows, auditNetSalesAmount, settlementSalesTotalWithAudit, 
    settlementRefundTotalWithAudit, settlementNetSalesWithAudit, settlementProductSalesSummaryRows, 
    settlementExpectedRevenueAmount, settlementDifferenceAmount, 
  };
}
