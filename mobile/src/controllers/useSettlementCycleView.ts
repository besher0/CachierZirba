import { useMemo } from "react";
import { ApiDailySettlement, AppScreenKey, EmployeeAbsenceEntry, EmployeeWithdrawalEntry, LocalDailySettlement } from "../types";
import { normalizeIsoTimestamp } from "../support/appSupport";

interface UseSettlementCycleViewInput {
  selectedStoreId: string;
  heavyReportScreen: AppScreenKey;
  cashCarryByStore: Record<string, number>;
  selectedStoreSettlements: LocalDailySettlement[];
  selectedStoreRemoteSettlementDates: Set<string>;
  selectedStoreRemoteSettlements: ApiDailySettlement[];
  selectedStoreAbsences: EmployeeAbsenceEntry[];
  selectedStoreWithdrawals: EmployeeWithdrawalEntry[];
}

export function useSettlementCycleView(input: UseSettlementCycleViewInput) {
  const {
    selectedStoreId, heavyReportScreen, cashCarryByStore, selectedStoreSettlements, 
    selectedStoreRemoteSettlementDates, selectedStoreRemoteSettlements, selectedStoreAbsences, 
    selectedStoreWithdrawals, 
  } = input;

  const shouldComputePurchaseReports =
    heavyReportScreen === "purchases" || heavyReportScreen === "settlement";
  const shouldComputeExpenseReports =
    heavyReportScreen === "expenses" || heavyReportScreen === "settlement";
  const shouldComputeSettlementReports = heavyReportScreen === "settlement";
  const shouldComputeEmployeeReports =
    heavyReportScreen === "employees" || heavyReportScreen === "settlement";

  const settlementCycleStart = useMemo(() => {
    const candidates: Array<{
      clientClosureId: string;
      businessDate: string;
      closedAt: string;
    }> = [];

    selectedStoreSettlements.forEach((item) => {
      if (selectedStoreRemoteSettlementDates.has(item.businessDate)) {
        return;
      }

      const candidate = normalizeIsoTimestamp(
        item.syncedAt ?? item.createdLocallyAt,
      );
      if (candidate) {
        candidates.push({
          clientClosureId: item.clientClosureId,
          businessDate: item.businessDate,
          closedAt: candidate,
        });
      }
    });

    selectedStoreRemoteSettlements.forEach((item) => {
      const candidate = normalizeIsoTimestamp(item.syncedAt);
      if (candidate) {
        candidates.push({
          clientClosureId: item.clientClosureId,
          businessDate: item.businessDate,
          closedAt: candidate,
        });
      }
    });

    if (candidates.length === 0) {
      return null;
    }

    return candidates.sort((a, b) => {
      const dateComparison = b.businessDate.localeCompare(a.businessDate);
      return dateComparison || b.closedAt.localeCompare(a.closedAt);
    })[0];
  }, [
    selectedStoreRemoteSettlementDates,
    selectedStoreRemoteSettlements,
    selectedStoreSettlements,
  ]);
  const settlementCycleStartIso = settlementCycleStart?.closedAt ?? null;
  const settlementCycleStartClosureId =
    settlementCycleStart?.clientClosureId ?? null;

  const carryInAmount = useMemo(
    () =>
      Number(
        Math.abs(cashCarryByStore[selectedStoreId] ?? 0).toFixed(2),
      ),
    [cashCarryByStore, selectedStoreId],
  );

  const recentAbsenceRows = useMemo(
    () =>
      [...selectedStoreAbsences]
        .sort((a, b) => b.absenceDate.localeCompare(a.absenceDate))
        .slice(0, 10),
    [selectedStoreAbsences],
  );

  const recentWithdrawalRows = useMemo(
    () =>
      [...selectedStoreWithdrawals]
        .sort((a, b) => b.withdrawalDate.localeCompare(a.withdrawalDate))
        .slice(0, 10),
    [selectedStoreWithdrawals],
  );

  return {
    shouldComputePurchaseReports, shouldComputeExpenseReports, shouldComputeSettlementReports, 
    shouldComputeEmployeeReports, settlementCycleStartIso, settlementCycleStartClosureId, 
    carryInAmount, recentAbsenceRows, recentWithdrawalRows, 
  };
}
