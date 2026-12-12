import { useCallback } from "react";
import { STORAGE_KEYS } from "../config";
import { ApiError } from "../services/api";
import { ApiCashboxWithdrawal, ApiDailySettlement, ApiExpense, ApiInventoryAdjustment, ApiInventoryDestruction, ApiInventoryStockRow, ApiOrder, ApiProductSalesSummaryRow, ApiPurchase, AppScreenKey, AuthSession, DashboardStoreSummary } from "../types";
import { isLikelyNetworkError, saveObject } from "../support/appSupport";
import { RefreshTimestamps } from "./controllerShared";

interface UseAuthActionsInput {
  setSession: React.Dispatch<React.SetStateAction<AuthSession | null>>;
  setPasswordInput: React.Dispatch<React.SetStateAction<string>>;
  setActiveScreen: React.Dispatch<React.SetStateAction<AppScreenKey>>;
  refreshTimestampsRef: React.RefObject<RefreshTimestamps>;
  setStatusMessage: React.Dispatch<React.SetStateAction<string>>;
  setDashboardTotals: React.Dispatch<React.SetStateAction<{ ordersCount: number; completedRevenue: number; refundAmount: number; sharesAmount: number; cashBoxAmount: number; cashBoxWithdrawalsAmount: number; actualCashBoxRemainingAmount: number; expectedCarryForwardAmount: number; actualRemainingAmount: number; settlementDifferenceAmount: number; netProfit: number; } | null>>;
  setDashboardSummaries: React.Dispatch<React.SetStateAction<DashboardStoreSummary[]>>;
  setAdminCashboxWithdrawals: React.Dispatch<React.SetStateAction<ApiCashboxWithdrawal[]>>;
  setAdminProductSalesRows: React.Dispatch<React.SetStateAction<ApiProductSalesSummaryRow[]>>;
  setRemoteOrders: React.Dispatch<React.SetStateAction<ApiOrder[]>>;
  setRemoteSettlements: React.Dispatch<React.SetStateAction<ApiDailySettlement[]>>;
  setRemoteExpenses: React.Dispatch<React.SetStateAction<ApiExpense[]>>;
  setRemotePurchases: React.Dispatch<React.SetStateAction<ApiPurchase[]>>;
  setRemoteInventoryAdjustments: React.Dispatch<React.SetStateAction<ApiInventoryAdjustment[]>>;
  setRemoteInventoryDestructions: React.Dispatch<React.SetStateAction<ApiInventoryDestruction[]>>;
  setRemoteInventoryStockRows: React.Dispatch<React.SetStateAction<ApiInventoryStockRow[]>>;
}

export function useAuthActions(input: UseAuthActionsInput) {
  const {
    setSession, setPasswordInput, setActiveScreen, refreshTimestampsRef, setStatusMessage, 
    setDashboardTotals, setDashboardSummaries, setAdminCashboxWithdrawals, setAdminProductSalesRows, 
    setRemoteOrders, setRemoteSettlements, setRemoteExpenses, setRemotePurchases, 
    setRemoteInventoryAdjustments, setRemoteInventoryDestructions, setRemoteInventoryStockRows, 
  } = input;

  const logout = useCallback((message: string) => {
    setSession(null);
    setPasswordInput("");
    refreshTimestampsRef.current = {};
    void saveObject(STORAGE_KEYS.refreshTimestamps, {});
    setDashboardTotals(null);
    setDashboardSummaries([]);
    setAdminCashboxWithdrawals([]);
    setAdminProductSalesRows([]);
    setRemoteOrders([]);
    setRemoteSettlements([]);
    setRemoteExpenses([]);
    setRemotePurchases([]);
    setRemoteInventoryAdjustments([]);
    setRemoteInventoryDestructions([]);
    setRemoteInventoryStockRows([]);
    setActiveScreen("pos");
    setStatusMessage(message);
  }, []);

  const handleApiFailure = useCallback(
    (error: unknown, fallbackMessage: string) => {
      if (error instanceof ApiError && error.status === 401) {
        logout("انتهت الجلسة، سجّل الدخول من جديد.");
        return;
      }

      if (isLikelyNetworkError(error)) {
        setStatusMessage(
          "تعذر الوصول للسيرفر حالياً، التطبيق يعمل على البيانات المحلية.",
        );
        return;
      }

      setStatusMessage(fallbackMessage);
    },
    [logout],
  );

  return {
    logout, handleApiFailure, 
  };
}
