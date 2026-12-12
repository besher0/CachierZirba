import AsyncStorage from "@react-native-async-storage/async-storage";
import { useRef, useState } from "react";
import { ApiCashboxWithdrawal, ApiDailySettlement, ApiExpense, ApiInventoryAdjustment, ApiInventoryDestruction, ApiInventoryStockRow, ApiOrder, ApiProductSalesSummaryRow, ApiPurchase, DashboardResponse, DashboardStoreSummary, LocalOrder } from "../types";
import { createOrderReceiptStore } from "./orderDeletionSync";
import { ExpenseRow, OrderHistoryRow, SettlementDayDetail } from "../support/appSupport";

interface UseRemoteReportingStateInput {
  orders: LocalOrder[];
}

export function useRemoteReportingState(input: UseRemoteReportingStateInput) {
  const {
    orders, 
  } = input;

  const [dashboardTotals, setDashboardTotals] = useState<
    DashboardResponse["totals"] | null
  >(null);
  const [dashboardSummaries, setDashboardSummaries] = useState<
    DashboardStoreSummary[]
  >([]);
  const [adminCashboxWithdrawals, setAdminCashboxWithdrawals] = useState<
    ApiCashboxWithdrawal[]
  >([]);
  const [adminProductSalesRows, setAdminProductSalesRows] = useState<
    ApiProductSalesSummaryRow[]
  >([]);
  const [remoteOrders, setRemoteOrders] = useState<ApiOrder[]>([]);
  const [orderReceipts] = useState(() => createOrderReceiptStore(AsyncStorage));
  const [deletedOrderKeys, setDeletedOrderKeys] = useState<ReadonlySet<string>>(() => new Set());
  const deletedOrderKeysRef = useRef<ReadonlySet<string>>(new Set());
  const orderReconcileInFlightRef = useRef(new Set<string>());
  const orderSnapshotRef = useRef({
    orders, remoteOrders, token: "", storeId: "", online: false, ready: false,
  });
  const [remoteSettlements, setRemoteSettlements] = useState<
    ApiDailySettlement[]
  >([]);
  const [remoteExpenses, setRemoteExpenses] = useState<ApiExpense[]>([]);
  const [remotePurchases, setRemotePurchases] = useState<ApiPurchase[]>([]);
  const [remoteInventoryAdjustments, setRemoteInventoryAdjustments] = useState<
    ApiInventoryAdjustment[]
  >([]);
  const [remoteInventoryDestructions, setRemoteInventoryDestructions] = useState<
    ApiInventoryDestruction[]
  >([]);
  const [remoteInventoryStockRows, setRemoteInventoryStockRows] = useState<
    ApiInventoryStockRow[]
  >([]);
  const [selectedOrderInvoice, setSelectedOrderInvoice] =
    useState<OrderHistoryRow | null>(null);
  const [selectedSettlementDetail, setSelectedSettlementDetail] =
    useState<SettlementDayDetail | null>(null);
  const [selectedExpenseDetails, setSelectedExpenseDetails] =
    useState<ExpenseRow | null>(null);
  const [isTodayPurchasesInvoiceOpen, setIsTodayPurchasesInvoiceOpen] =
    useState(false);

  return {
    dashboardTotals, setDashboardTotals, dashboardSummaries, setDashboardSummaries, 
    setAdminCashboxWithdrawals, adminCashboxWithdrawals, adminProductSalesRows, 
    setAdminProductSalesRows, remoteOrders, setRemoteOrders, orderReceipts, deletedOrderKeys, 
    setDeletedOrderKeys, deletedOrderKeysRef, orderReconcileInFlightRef, orderSnapshotRef, 
    remoteSettlements, setRemoteSettlements, remoteExpenses, setRemoteExpenses, remotePurchases, 
    setRemotePurchases, remoteInventoryAdjustments, setRemoteInventoryAdjustments, 
    remoteInventoryDestructions, setRemoteInventoryDestructions, remoteInventoryStockRows, 
    setRemoteInventoryStockRows, selectedOrderInvoice, setSelectedOrderInvoice, 
    setSelectedSettlementDetail, selectedSettlementDetail, setSelectedExpenseDetails, 
    selectedExpenseDetails, setIsTodayPurchasesInvoiceOpen, isTodayPurchasesInvoiceOpen, 
  };
}
