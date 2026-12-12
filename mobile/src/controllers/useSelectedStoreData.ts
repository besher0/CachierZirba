import { useEffect, useMemo, useState } from "react";
import { AppState } from "react-native";
import { ApiDailySettlement, Employee, EmployeeAbsenceEntry, EmployeeWithdrawalEntry, LocalDailySettlement, LocalExpense, LocalOrder, LocalPurchase } from "../types";
import { toIsoDateOnlyInTimeZone } from "../utils/businessDate";
import { orderKey } from "./orderDeletionSync";

interface UseSelectedStoreDataInput {
  isOnline: boolean;
  selectedStoreId: string;
  reportOrders: LocalOrder[];
  dailySettlements: LocalDailySettlement[];
  expenses: LocalExpense[];
  purchases: LocalPurchase[];
  deletedOrderKeys: ReadonlySet<string>;
  remoteSettlements: ApiDailySettlement[];
  employees: Employee[];
  employeeAbsences: EmployeeAbsenceEntry[];
  employeeWithdrawals: EmployeeWithdrawalEntry[];
}

export function useSelectedStoreData(input: UseSelectedStoreDataInput) {
  const {
    isOnline, selectedStoreId, reportOrders, dailySettlements, expenses, purchases, deletedOrderKeys, 
    remoteSettlements, employees, employeeAbsences, employeeWithdrawals, 
  } = input;

  const selectedStoreOrders = useMemo(
    () =>
      reportOrders.filter(
        (order) =>
          order.storeId === selectedStoreId &&
          !deletedOrderKeys.has(orderKey(order)) &&
          (!isOnline || order.synced !== true),
      ),
    [deletedOrderKeys, isOnline, reportOrders, selectedStoreId],
  );

  const selectedStoreSettlements = useMemo(
    () =>
      dailySettlements.filter(
        (item) => item.storeId === selectedStoreId && item.synced !== true,
      ),
    [dailySettlements, selectedStoreId],
  );

  const selectedStoreExpenses = useMemo(
    () =>
      expenses.filter(
        (item) =>
          item.storeId === selectedStoreId &&
          (!isOnline || item.synced !== true),
      ),
    [expenses, isOnline, selectedStoreId],
  );

  const selectedStorePurchases = useMemo(
    () =>
      purchases.filter(
        (item) => item.storeId === selectedStoreId && item.synced !== true,
      ),
    [purchases, selectedStoreId],
  );

  const selectedStoreEmployees = useMemo(
    () =>
      employees.filter(
        (item) => item.storeId === selectedStoreId && item.isActive,
      ),
    [employees, selectedStoreId],
  );

  const selectedStoreAbsences = useMemo(
    () => employeeAbsences.filter((item) => item.storeId === selectedStoreId),
    [employeeAbsences, selectedStoreId],
  );

  const selectedStoreWithdrawals = useMemo(
    () =>
      employeeWithdrawals.filter((item) => item.storeId === selectedStoreId),
    [employeeWithdrawals, selectedStoreId],
  );

  const selectedStoreRemoteSettlements = useMemo(
    () => remoteSettlements.filter((item) => item.storeId === selectedStoreId),
    [remoteSettlements, selectedStoreId],
  );

  const selectedStoreRemoteSettlementDates = useMemo(
    () =>
      new Set(
        selectedStoreRemoteSettlements.map((item) => item.businessDate),
      ),
    [selectedStoreRemoteSettlements],
  );

  const [todayDate, setTodayDate] = useState(() =>
    toIsoDateOnlyInTimeZone(new Date()),
  );

  useEffect(() => {
    const refreshTodayDate = () => {
      const nextDate = toIsoDateOnlyInTimeZone(new Date());
      setTodayDate((currentDate) =>
        currentDate === nextDate ? currentDate : nextDate,
      );
    };
    const intervalId = setInterval(refreshTodayDate, 30000);
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") {
        refreshTodayDate();
      }
    });

    return () => {
      clearInterval(intervalId);
      subscription.remove();
    };
  }, []);

  return {
    selectedStoreOrders, selectedStoreSettlements, selectedStoreExpenses, selectedStorePurchases, 
    selectedStoreEmployees, selectedStoreAbsences, selectedStoreWithdrawals, 
    selectedStoreRemoteSettlements, selectedStoreRemoteSettlementDates, todayDate, 
  };
}
