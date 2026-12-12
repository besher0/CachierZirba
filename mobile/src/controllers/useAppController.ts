import { useAudioPlayer } from "expo-audio";
import DateTimePicker from "@react-native-community/datetimepicker";
import { useCallback, useEffect, useMemo, useState } from "react";
import { DraggableGrid } from "react-native-draggable-grid";
import { Animated, Image, InteractionManager, Modal, Platform, ScrollView, Text, TextInput, useWindowDimensions, View } from "react-native";
import { STORAGE_KEYS } from "../config";
import { LocalOrder, SyncJob } from "../types";
import { styles } from "../views/appStyles";
import { createDeferredArrayWriter } from "./deferredArrayWriter";
import { Pressable } from "../components/TapPressable";
import { BRAND_CATEGORY, BRAND_FULL, BRAND_NAME, CLICK_SOUND_SOURCE, ExpenseRow, ICE_CREAM_CART_ITEM_ID, ICE_CREAM_CART_ITEM_NAME, MISC_CART_ITEM_ID, MISC_CART_ITEM_NAME, formatMoney, formatQuantity, normalizeIsoTimestamp, saveArray, toOrderStatusLabel, toPaymentMethodLabel, toShortDate } from "../support/appSupport";
import { ADMIN_DASHBOARD_ALL_STORES, PAYROLL_WEEKDAY_OPTIONS, toBusinessDateFromTimestamp } from "./controllerShared";
import { useNavigationController } from "./useNavigationController";
import { useProductCatalogView } from "./useProductCatalogView";
import { useSelectedStoreData } from "./useSelectedStoreData";
import { useMergedHistory } from "./useMergedHistory";
import { usePurchaseReports } from "./usePurchaseReports";
import { useSalesReportRows } from "./useSalesReportRows";
import { useSettlementDetails } from "./useSettlementDetails";
import { useInventoryReports } from "./useInventoryReports";
import { useSettlementReports } from "./useSettlementReports";
import { useDashboardView } from "./useDashboardView";
import { useSyncRecordUpdates } from "./useSyncRecordUpdates";
import { useResourceFetchers } from "./useResourceFetchers";
import { useRefreshCoordinator } from "./useRefreshCoordinator";
import { useDateFilters } from "./useDateFilters";
import { useSyncQueueController } from "./useSyncQueueController";
import { usePosKeypad } from "./usePosKeypad";
import { useCartActions } from "./useCartActions";
import { useOrderActions } from "./useOrderActions";
import { useSettlementActions } from "./useSettlementActions";
import { useExpenseActions } from "./useExpenseActions";
import { useProductActions } from "./useProductActions";
import { usePurchaseActions } from "./usePurchaseActions";
import { useEmployeeActions } from "./useEmployeeActions";
import { useInventoryActions } from "./useInventoryActions";
import { useExportActions } from "./useExportActions";
import { useOrderReconciliation } from "./useOrderReconciliation";
import { useSessionLifecycle } from "./useSessionLifecycle";
import { useSyncLifecycle } from "./useSyncLifecycle";
import { useTawasiPadAction } from "./useTawasiPadAction";
import { useControllerRuntimeState } from "./useControllerRuntimeState";
import { useLocalSalesState } from "./useLocalSalesState";
import { useRemoteReportingState } from "./useRemoteReportingState";
import { useExpenseFormState } from "./useExpenseFormState";
import { usePurchaseCatalogState } from "./usePurchaseCatalogState";
import { useEmployeeInventoryState } from "./useEmployeeInventoryState";
import { useAdminNavigationState } from "./useAdminNavigationState";
import { useCartTotals } from "./useCartTotals";
import { useReportScheduling } from "./useReportScheduling";
import { useSettlementCycleView } from "./useSettlementCycleView";
import { useAuthActions } from "./useAuthActions";
import { useAdminCashboxActions } from "./useAdminCashboxActions";
import { useSessionValidation } from "./useSessionValidation";
import { useSettlementInputActions } from "./useSettlementInputActions";

export function useAppController() {
  const { width, height } = useWindowDimensions();
  const shortestSide = Math.min(width, height);
  const isDesktop = shortestSide >= 960;
  const isPosSplit = width >= 760;
  const isPortrait = height >= width;
  const isPortraitMobile = !isDesktop && height >= width;
  const showPageSwitchControls = !isDesktop || isPortrait;
  const mobileNavDrawerWidth = Math.min(Math.max(width * 0.78, 260), 360);
  const tapPlayer = useAudioPlayer(CLICK_SOUND_SOURCE);

  const playTapSound = useCallback(() => {
    try {
      void tapPlayer.seekTo(0);
      tapPlayer.play();
    } catch {
      // Ignore click sound failures to keep button interactions responsive.
    }
  }, [tapPlayer]);

  const {
    isBootstrapping, setIsBootstrapping, session, setSession, usernameInput, setUsernameInput, 
    setPasswordInput, passwordInput, setIsLoggingIn, isLoggingIn, activeScreen, setActiveScreen, 
    isOnline, setIsOnline, setIsSyncing, isSyncing, isSubmittingOrder, setIsRefreshingActiveScreen, 
    isRefreshingActiveScreen, isSavingTawasi, setIsSavingTawasi, isSavingSupplyPayment, 
    setIsSavingSupplyPayment, pendingPurchaseDeleteIds, setPendingPurchaseDeleteIds, isSyncingRef, 
    activeScreenRef, isBuildingOrderRef, inFlightSyncJobIdsRef, syncRetryDelayMsRef, 
    nextSyncAttemptAtRef, syncWasAvailableRef, syncQueueRef, setSyncRetryTick, syncRetryTick, 
    pendingOrderSyncMarkIdsRef, reportOrdersSyncVersionRef, heavyReportScreenVersionRef, 
    hasLoadedCashCarryRef, refreshTimestampsRef, resourceRefreshPromisesRef, 
    settlementRefreshPromiseRef, latestRemoteSettlementCycleRef, activeScreenRefreshPromiseRef, 
    refreshActiveScreenDataRef, appStateRef, setStatusMessage, statusMessage, 
  } = useControllerRuntimeState();

  const {
    stores, setStores, selectedStoreId, setSelectedStoreId, orders, setOrders, reportOrders, 
    setReportOrders, setHeavyReportScreen, heavyReportScreen, dailySettlements, setDailySettlements, 
    expenses, setExpenses, purchases, setPurchases, inventoryAdjustments, setInventoryAdjustments, 
    inventoryDestructions, setInventoryDestructions, queue, setQueue, cart, setCart, discountInput, 
    setDiscountInput, setPosPadInput, posPadInput, setPendingMultiplier, pendingMultiplier, 
    pendingAmountValue, setPendingAmountValue, cashCarryByStore, setCashCarryByStore, setIsRefundMode, 
    isRefundMode, isPosProductReordering, setIsPosProductReordering, activePosProductKey, 
    setActivePosProductKey, cashBoxInput, setCashBoxInput, sharesInput, setSharesInput, 
    actualRemainingInput, setActualRemainingInput, setSettlementNoteInput, settlementNoteInput, 
  } = useLocalSalesState({
    activeScreen, activeScreenRef, 
  });

  const {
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
  } = useRemoteReportingState({
    orders, 
  });

  const {
    setExpenseEditingId, expenseEditingId, setExpenseDateInput, expenseDateInput, 
    expenseCategoryOptions, setExpenseCategoryOptions, expenseCategoryInput, setExpenseCategoryInput, 
    newExpenseCategoryLabelInput, setNewExpenseCategoryLabelInput, setExpenseDescriptionInput, 
    expenseDescriptionInput, setExpenseAmountInput, expenseAmountInput, setExpenseNoteInput, 
    expenseNoteInput, setExpenseImageLocalUri, expenseImageLocalUri, isPickingExpenseImage, 
    setIsPickingExpenseImage, expenseFilterCategory, setExpenseFilterCategory, expenseFilterFrom, 
    setExpenseFilterFrom, expenseFilterTo, setExpenseFilterTo, expenseFilterText, setExpenseFilterText, 
  } = useExpenseFormState();

  const {
    purchaseFilterProduct, setPurchaseFilterProduct, purchaseFilterFrom, setPurchaseFilterFrom, 
    purchaseFilterTo, setPurchaseFilterTo, purchaseInvoiceDateInput, setPurchaseInvoiceDateInput, 
    activePurchaseInvoiceDate, setActivePurchaseInvoiceDate, setPurchaseInvoiceNotesByKey, 
    purchaseInvoiceNotesByKey, setPurchaseInvoiceNoteInput, purchaseInvoiceNoteInput, 
    setTawasiCapitalInput, tawasiCapitalInput, setTawasiSellPriceInput, tawasiSellPriceInput, 
    setTawasiNoteInput, tawasiNoteInput, setSupplyPaymentAmountInput, supplyPaymentAmountInput, 
    setSupplyPaymentNoteInput, supplyPaymentNoteInput, products, setProducts, productOrderByStore, 
    setProductOrderByStore, todaySupplyInputs, setTodaySupplyInputs, setIsProductFormOpen, 
    isProductFormOpen, setProductEditingId, productEditingId, setNewProductNameInput, 
    newProductNameInput, setNewProductUnitType, newProductUnitType, setNewProductSellPriceInput, 
    newProductSellPriceInput, setNewProductCostPriceInput, newProductCostPriceInput, 
    setNewProductExcludeFromPurchaseInvoice, newProductExcludeFromPurchaseInvoice, 
  } = usePurchaseCatalogState();
  const {
    employees, setEmployees, employeeAbsences, setEmployeeAbsences, employeeWithdrawals, 
    setEmployeeWithdrawals, setEmployeeNameInput, employeeNameInput, setEmployeeWeeklySalaryInput, 
    employeeWeeklySalaryInput, setEmployeePayrollWeekStartDayInput, employeePayrollWeekStartDayInput, 
    setEmployeeEditingId, employeeEditingId, setAbsenceEmployeeIdInput, absenceEmployeeIdInput, 
    absenceDateInput, setAbsenceDateInput, absenceNoteInput, setAbsenceNoteInput, 
    setWithdrawalEmployeeIdInput, withdrawalEmployeeIdInput, withdrawalDateInput, 
    setWithdrawalDateInput, withdrawalAmountInput, setWithdrawalAmountInput, withdrawalNoteInput, 
    setWithdrawalNoteInput, settlementActualInputs, setSettlementActualInputs, 
    setSelectedInventoryDestructionProductId, selectedInventoryDestructionProductId, 
    setInventoryDestructionQuantityInput, inventoryDestructionQuantityInput, 
    setInventoryDestructionNoteInput, inventoryDestructionNoteInput, setInventoryDestructionInputs, 
    inventoryDestructionInputs, setInventoryDestructionNoteInputs, inventoryDestructionNoteInputs, 
  } = useEmployeeInventoryState();
  const {
    adminFromDateInput, setAdminFromDateInput, adminToDateInput, setAdminToDateInput, 
    adminDashboardStoreId, setAdminDashboardStoreId, setAdminCashboxWithdrawalAmountInput, 
    adminCashboxWithdrawalAmountInput, adminCashboxWithdrawalNoteInput, 
    setAdminCashboxWithdrawalNoteInput, setAdminDatePickerTarget, adminDatePickerTarget, 
    setAdminDatePickerValue, adminDatePickerValue, adminProductSalesFromInput, 
    setAdminProductSalesFromInput, adminProductSalesToInput, setAdminProductSalesToInput, 
    selectedAdminProductSalesProductId, setSelectedAdminProductSalesProductId, 
    setAdminProductSalesDatePickerTarget, adminProductSalesDatePickerTarget, 
    setAdminProductSalesDatePickerValue, adminProductSalesDatePickerValue, setPurchaseDatePickerTarget, 
    purchaseDatePickerTarget, setPurchaseDatePickerValue, purchaseDatePickerValue, setIsMobileNavOpen, 
    isMobileNavOpen, isMobileNavVisible, setIsMobileNavVisible, mobileNavTranslateX, 
    mobileNavBackdropOpacity, 
  } = useAdminNavigationState();

  const authToken = session?.accessToken ?? "";
  const isAdmin = session?.user.role === "ADMIN";
  const isCashier = session?.user.role === "CASHIER";
  const canManageInventory = isCashier || isAdmin;
  const canManageExpenses = isCashier || isAdmin;
  const assignedStoreId = session?.user.storeId ?? null;
  orderSnapshotRef.current = {
    orders, remoteOrders, token: authToken, storeId: selectedStoreId,
    online: isOnline, ready: !isBootstrapping,
  };

  useEffect(() => {
    tapPlayer.volume = 0.48;
  }, [tapPlayer]);

  const {
    navItems, mobileNavItems, closeMobileNav, toggleMobileNav, activeScreenLabel, swipePanResponder, 
  } = useNavigationController({
    isDesktop, mobileNavDrawerWidth, activeScreen, setActiveScreen, isPosProductReordering, 
    selectedOrderInvoice, setIsMobileNavOpen, isMobileNavOpen, isMobileNavVisible, 
    setIsMobileNavVisible, mobileNavTranslateX, mobileNavBackdropOpacity, isAdmin, 
  });

  const canSwitchStore = isAdmin;

  const selectedStore = useMemo(
    () => stores.find((store) => store.id === selectedStoreId),
    [selectedStoreId, stores],
  );

  const {
    posProducts, compareProductDisplayRows, productByNormalizedName, productByClientProductId, 
    posProductGridData, posProductColumns, posProductItemHeight, 
  } = useProductCatalogView({
    width, isPosSplit, selectedStoreId, products, productOrderByStore, 
  });

  const {
    subtotal, total, padAmountPreview, 
  } = useCartTotals({
    cart, discountInput, pendingAmountValue, 
  });

  const {
    selectedStoreOrders, selectedStoreSettlements, selectedStoreExpenses, selectedStorePurchases, 
    selectedStoreEmployees, selectedStoreAbsences, selectedStoreWithdrawals, 
    selectedStoreRemoteSettlements, selectedStoreRemoteSettlementDates, todayDate, 
  } = useSelectedStoreData({
    isOnline, selectedStoreId, reportOrders, dailySettlements, expenses, purchases, deletedOrderKeys, 
    remoteSettlements, employees, employeeAbsences, employeeWithdrawals, 
  });

  useReportScheduling({
    activeScreen, reportOrdersSyncVersionRef, heavyReportScreenVersionRef, orders, setReportOrders, 
    setHeavyReportScreen, 
  });

  const {
    shouldComputePurchaseReports, shouldComputeExpenseReports, shouldComputeSettlementReports, 
    shouldComputeEmployeeReports, settlementCycleStartIso, settlementCycleStartClosureId, 
    carryInAmount, recentAbsenceRows, recentWithdrawalRows, 
  } = useSettlementCycleView({
    selectedStoreId, heavyReportScreen, cashCarryByStore, selectedStoreSettlements, 
    selectedStoreRemoteSettlementDates, selectedStoreRemoteSettlements, selectedStoreAbsences, 
    selectedStoreWithdrawals, 
  });

  const {
    allMergedOrderRows, mergedOrderRows, lastTwoCompletedSalesOrders, mergedSettlementRows, 
    mergedExpenseRows, effectiveExpenseCategoryOptions, toExpenseCategoryLabel, mergedPurchaseRows, 
    employeeNameById, settlementArchiveRows, latestInventoryAdjustmentByProduct, 
    mergedInventoryDestructions, 
  } = useMergedHistory({
    selectedStoreId, inventoryAdjustments, inventoryDestructions, queue, remoteOrders, 
    deletedOrderKeys, remoteSettlements, remoteExpenses, remotePurchases, remoteInventoryAdjustments, 
    remoteInventoryDestructions, expenseCategoryOptions, selectedStoreOrders, selectedStoreSettlements, 
    selectedStoreExpenses, selectedStorePurchases, selectedStoreEmployees, 
    shouldComputePurchaseReports, shouldComputeExpenseReports, shouldComputeSettlementReports, 
  });

  const isInCurrentSettlementCycle = useCallback(
    (recordDate: string, occurredAt: string) => {
      const normalizedOccurredAt = normalizeIsoTimestamp(occurredAt);

      if (!settlementCycleStartIso) {
        return normalizedOccurredAt
          ? normalizedOccurredAt <= new Date().toISOString()
          : recordDate <= todayDate;
      }

      return normalizedOccurredAt
        ? normalizedOccurredAt > settlementCycleStartIso
        : recordDate === todayDate;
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
        item.cycleStartClosureId !== undefined
          ? item.cycleStartClosureId === settlementCycleStartClosureId
          : isInCurrentSettlementCycle(item.expenseDate, item.occurredAt),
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

      return mergedExpenseRows.filter((item) => {
        if (
          expenseFilterCategory !== "ALL" &&
          item.category !== expenseFilterCategory
        ) {
          return false;
        }

        if (expenseFilterFrom && item.expenseDate < expenseFilterFrom) {
          return false;
        }

        if (expenseFilterTo && item.expenseDate > expenseFilterTo) {
          return false;
        }

        if (
          expenseFilterText &&
          !item.description
            .toLowerCase()
            .includes(expenseFilterText.toLowerCase())
        ) {
          return false;
        }

        return true;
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

  const {
    filteredPurchaseRows, purchaseHistorySummaryRows, purchaseInvoiceRows, purchaseInvoicePaymentRows, 
    purchaseInvoiceProductRows, purchaseInvoiceTawasiRows, purchaseInvoiceTotal, 
    purchaseInvoicePaymentsTotal, purchaseInvoiceBalance, updatePurchaseInvoiceNoteInput, 
    openSelectedPurchasesInvoice, openTodayPurchasesInvoice, closeTodayPurchasesInvoice, 
    activePurchaseInvoiceTitle, activePurchaseInvoiceNote, 
  } = usePurchaseReports({
    setStatusMessage, selectedStoreId, heavyReportScreen, setIsTodayPurchasesInvoiceOpen, 
    purchaseFilterProduct, purchaseFilterFrom, purchaseFilterTo, purchaseInvoiceDateInput, 
    setPurchaseInvoiceDateInput, activePurchaseInvoiceDate, setActivePurchaseInvoiceDate, 
    setPurchaseInvoiceNotesByKey, purchaseInvoiceNotesByKey, setPurchaseInvoiceNoteInput, 
    purchaseInvoiceNoteInput, posProducts, todayDate, mergedPurchaseRows, 
  });

  const {
    buildProductSalesSummaryRowsForOrders, purchaseProductSalesSummaryRows, 
  } = useSalesReportRows({
    activeScreen, isOnline, setStatusMessage, selectedStoreId, heavyReportScreen, setRemoteOrders, 
    deletedOrderKeysRef, purchaseFilterProduct, purchaseFilterFrom, purchaseFilterTo, authToken, 
    compareProductDisplayRows, productByNormalizedName, allMergedOrderRows, 
  });

  const openExpenseDetails = useCallback((item: ExpenseRow) => {
    setSelectedExpenseDetails(item);
  }, []);

  const {
    openSettlementDetails, 
  } = useSettlementDetails({
    isOnline, setStatusMessage, selectedStoreId, deletedOrderKeysRef, setSelectedSettlementDetail, 
    authToken, mergedSettlementRows, employeeNameById, buildProductSalesSummaryRowsForOrders, 
  });

  const {
    productSupplyRows, settlementInventoryDestructionRows, 
  } = useInventoryReports({
    isOnline, selectedStoreId, remoteInventoryStockRows, todaySupplyInputs, posProducts, 
    productByNormalizedName, productByClientProductId, todayDate, shouldComputePurchaseReports, 
    shouldComputeSettlementReports, allMergedOrderRows, mergedPurchaseRows, 
    latestInventoryAdjustmentByProduct, mergedInventoryDestructions, isInCurrentSettlementCycle, 
  });

  const {
    todaySalesTotal, todayRefundTotal, todayNetSales, todayExpensesTotal, todayPurchasesTotal, 
    todaySupplyPurchasesTotal, todayTawasiTotal, weekStartDate, weekEndDate, 
    todayEmployeeWithdrawalsTotal, employeeWeeklySnapshots, todayExpectedRemaining, 
    settlementCarryForwardAmount, settlementOverDistributedAmount, productSalesSummaryRows, 
    pieceStockAuditRows, auditNetSalesAmount, settlementSalesTotalWithAudit, 
    settlementRefundTotalWithAudit, settlementNetSalesWithAudit, settlementProductSalesSummaryRows, 
    settlementExpectedRevenueAmount, settlementDifferenceAmount, 
  } = useSettlementReports({
    cashBoxInput, sharesInput, actualRemainingInput, settlementActualInputs, isAdmin, 
    compareProductDisplayRows, selectedStoreEmployees, selectedStoreAbsences, selectedStoreWithdrawals, 
    todayDate, shouldComputeSettlementReports, shouldComputeEmployeeReports, carryInAmount, 
    ordersInCurrentCycle, expensesInCurrentCycle, purchasesInCurrentCycle, withdrawalsInCurrentCycle, 
    buildProductSalesSummaryRowsForOrders, productSupplyRows, 
  });

  const {
    visibleDashboardSummaries, effectiveDashboardTotals, selectedAdminCashboxRemainingAmount, 
    selectedAdminProductSalesProduct, selectedAdminProductSalesRow, 
  } = useDashboardView({
    dashboardTotals, dashboardSummaries, adminProductSalesRows, adminDashboardStoreId, 
    selectedAdminProductSalesProductId, setSelectedAdminProductSalesProductId, isAdmin, 
    productSupplyRows, 
  });

  const {
    logout, handleApiFailure, 
  } = useAuthActions({
    setSession, setPasswordInput, setActiveScreen, refreshTimestampsRef, setStatusMessage, 
    setDashboardTotals, setDashboardSummaries, setAdminCashboxWithdrawals, setAdminProductSalesRows, 
    setRemoteOrders, setRemoteSettlements, setRemoteExpenses, setRemotePurchases, 
    setRemoteInventoryAdjustments, setRemoteInventoryDestructions, setRemoteInventoryStockRows, 
  });

  const [storageWriters] = useState(() => {
    const writer = createDeferredArrayWriter({
      write: saveArray,
      afterInteractions: (callback) => { InteractionManager.runAfterInteractions(callback); },
    });
    return {
      persistArrayDeferred: (key: string, value: unknown[]) => writer.schedule(key, value, 350),
      persistSyncQueue: (next: SyncJob[]) => writer.schedule(STORAGE_KEYS.syncQueue, next, 350),
      persistOrders: (next: LocalOrder[]) => writer.schedule(STORAGE_KEYS.orders, next, 250),
      flushDeferredArrayPersistence: writer.flushAll,
      flushOrdersPersistence: () => writer.flush(STORAGE_KEYS.orders),
      flushSyncQueuePersistence: () => writer.flush(STORAGE_KEYS.syncQueue),
    };
  });
  const {
    persistArrayDeferred, persistSyncQueue, persistOrders,
    flushDeferredArrayPersistence, flushOrdersPersistence, flushSyncQueuePersistence,
  } = storageWriters;

  const {
    flushPendingOrderSyncMarks, releaseOrderBuildLock, reconcileKnownOrderCache, 
    submitOrderWithReceipt, 
  } = useOrderReconciliation({
    isBuildingOrderRef, pendingOrderSyncMarkIdsRef, reportOrdersSyncVersionRef, refreshTimestampsRef, 
    setOrders, setReportOrders, setQueue, setRemoteOrders, orderReceipts, setDeletedOrderKeys, 
    deletedOrderKeysRef, orderReconcileInFlightRef, orderSnapshotRef, setSelectedOrderInvoice, 
    setSelectedSettlementDetail, persistOrders, flushDeferredArrayPersistence, flushOrdersPersistence, 
    flushSyncQueuePersistence, persistSyncQueue, 
  });

  const {
    markSettlementSynced, removeSettlementAdjustmentOrders, markExpenseSynced, markPurchaseSynced, 
    replaceRemotePurchases, upsertRemoteOrder, upsertRemotePurchase, upsertRemoteExpense, 
    upsertRemoteSettlement, removeRemotePurchase, removeRemoteExpense, upsertSyncedProduct, 
    removeSyncedProduct, markProductSynced, markInventoryAdjustmentSynced, 
    markInventoryDestructionSynced, upsertRemoteInventoryAdjustment, upsertRemoteInventoryDestruction, 
    markEmployeeSynced, upsertSyncedEmployee, markEmployeeAbsenceSynced, upsertSyncedEmployeeAbsence, 
    removeSyncedEmployeeAbsence, markEmployeeWithdrawalSynced, upsertSyncedEmployeeWithdrawal, 
    removeSyncedEmployeeWithdrawal, enqueueJob, 
  } = useSyncRecordUpdates({
    inFlightSyncJobIdsRef, setOrders, setDailySettlements, setExpenses, setPurchases, 
    setInventoryAdjustments, setInventoryDestructions, setQueue, setRemoteOrders, deletedOrderKeysRef, 
    setRemoteSettlements, setRemoteExpenses, setRemotePurchases, setRemoteInventoryAdjustments, 
    setRemoteInventoryDestructions, setProducts, setEmployees, setEmployeeAbsences, 
    setEmployeeWithdrawals, persistOrders, persistSyncQueue, persistArrayDeferred, 
  });

  const {
    refreshStoresData, refreshOrdersData, refreshDailySettlementsData, refreshExpensesData, 
    refreshPurchasesData, refreshInventoryData, refreshEmployeesData, refreshProductsData, 
    refreshSettlementData, refreshDashboardData, refreshAdminCashboxWithdrawalsData, 
    refreshAdminProductSalesData, 
  } = useResourceFetchers({
    isOnline, settlementRefreshPromiseRef, latestRemoteSettlementCycleRef, setStatusMessage, setStores, 
    setSelectedStoreId, selectedStoreId, setOrders, dailySettlements, setDailySettlements, setExpenses, 
    setQueue, queue, setCashCarryByStore, setDashboardTotals, setDashboardSummaries, 
    setAdminCashboxWithdrawals, setAdminProductSalesRows, setRemoteOrders, deletedOrderKeysRef, 
    orderSnapshotRef, setRemoteSettlements, setRemoteExpenses, setRemoteInventoryAdjustments, 
    setRemoteInventoryDestructions, setRemoteInventoryStockRows, setProducts, setEmployees, 
    setEmployeeAbsences, setEmployeeWithdrawals, adminFromDateInput, adminToDateInput, 
    adminProductSalesFromInput, adminProductSalesToInput, authToken, isAdmin, isCashier, 
    assignedStoreId, todayDate, settlementCycleStartIso, settlementCycleStartClosureId, 
    handleApiFailure, persistOrders, persistSyncQueue, reconcileKnownOrderCache, 
    replaceRemotePurchases, 
  });

  const {
    updateAdminCashboxWithdrawalAmountInput, submitAdminCashboxWithdrawal, 
  } = useAdminCashboxActions({
    isOnline, setStatusMessage, setAdminCashboxWithdrawals, setAdminCashboxWithdrawalAmountInput, 
    adminCashboxWithdrawalAmountInput, adminCashboxWithdrawalNoteInput, 
    setAdminCashboxWithdrawalNoteInput, authToken, isAdmin, selectedAdminCashboxRemainingAmount, 
    handleApiFailure, refreshDashboardData, 
  });

  const {
    invalidateRefreshResources, refreshActiveScreenData, 
  } = useRefreshCoordinator({
    isBootstrapping, session, activeScreen, isOnline, setIsRefreshingActiveScreen, 
    refreshTimestampsRef, resourceRefreshPromisesRef, activeScreenRefreshPromiseRef, 
    refreshActiveScreenDataRef, selectedStoreId, adminFromDateInput, adminToDateInput, 
    adminProductSalesFromInput, adminProductSalesToInput, authToken, isAdmin, reconcileKnownOrderCache, 
    refreshStoresData, refreshOrdersData, refreshExpensesData, refreshInventoryData, 
    refreshEmployeesData, refreshProductsData, refreshSettlementData, refreshDashboardData, 
    refreshAdminProductSalesData, 
  });

  const {
    openAdminDatePicker, clearAdminDateFilters, closeAdminDatePicker, confirmAdminDatePicker, 
    onAdminDatePickerChange, openAdminProductSalesDatePicker, clearAdminProductSalesDateFilters, 
    closeAdminProductSalesDatePicker, confirmAdminProductSalesDatePicker, 
    onAdminProductSalesDatePickerChange, openPurchaseDatePicker, clearPurchaseDateFilters, 
    closePurchaseDatePicker, confirmPurchaseDatePicker, onPurchaseDatePickerChange, 
    purchaseDatePickerInputValue, updatePurchaseDatePickerInputValue, 
  } = useDateFilters({
    setStatusMessage, setAdminProductSalesRows, setPurchaseFilterFrom, purchaseFilterFrom, 
    setPurchaseFilterTo, purchaseFilterTo, setAdminFromDateInput, adminFromDateInput, 
    setAdminToDateInput, adminToDateInput, setAdminDatePickerTarget, adminDatePickerTarget, 
    setAdminDatePickerValue, adminDatePickerValue, setAdminProductSalesFromInput, 
    adminProductSalesFromInput, setAdminProductSalesToInput, adminProductSalesToInput, 
    setAdminProductSalesDatePickerTarget, adminProductSalesDatePickerTarget, 
    setAdminProductSalesDatePickerValue, adminProductSalesDatePickerValue, setPurchaseDatePickerTarget, 
    purchaseDatePickerTarget, setPurchaseDatePickerValue, purchaseDatePickerValue, 
  });

  const {
    validateSession, 
  } = useSessionValidation({
    setSession, isOnline, setStatusMessage, setSelectedStoreId, authToken, logout, 
  });

  const {
    syncQueue, 
  } = useSyncQueueController({
    isOnline, setIsSyncing, isSyncingRef, activeScreenRef, inFlightSyncJobIdsRef, syncRetryDelayMsRef, 
    nextSyncAttemptAtRef, setStatusMessage, expenses, setExpenses, queue, setQueue, authToken, isAdmin, 
    logout, persistSyncQueue, submitOrderWithReceipt, markSettlementSynced, 
    removeSettlementAdjustmentOrders, markExpenseSynced, markPurchaseSynced, upsertRemoteOrder, 
    upsertRemotePurchase, upsertRemoteExpense, upsertRemoteSettlement, removeRemotePurchase, 
    removeRemoteExpense, upsertSyncedProduct, removeSyncedProduct, markProductSynced, 
    markInventoryAdjustmentSynced, markInventoryDestructionSynced, upsertRemoteInventoryAdjustment, 
    upsertRemoteInventoryDestruction, markEmployeeSynced, upsertSyncedEmployee, 
    markEmployeeAbsenceSynced, upsertSyncedEmployeeAbsence, removeSyncedEmployeeAbsence, 
    markEmployeeWithdrawalSynced, upsertSyncedEmployeeWithdrawal, removeSyncedEmployeeWithdrawal, 
    refreshDailySettlementsData, invalidateRefreshResources, 
  });

  const {
    loginUser, 
  } = useSessionLifecycle({
    isDesktop, mobileNavDrawerWidth, setIsBootstrapping, isBootstrapping, setSession, session, 
    usernameInput, passwordInput, setPasswordInput, setIsLoggingIn, setActiveScreen, activeScreen, 
    setIsOnline, isOnline, syncRetryDelayMsRef, nextSyncAttemptAtRef, syncWasAvailableRef, 
    syncQueueRef, hasLoadedCashCarryRef, refreshTimestampsRef, refreshActiveScreenDataRef, appStateRef, 
    setStatusMessage, setStores, stores, setSelectedStoreId, selectedStoreId, setOrders, 
    setReportOrders, setDailySettlements, setExpenses, setPurchases, setInventoryAdjustments, 
    inventoryAdjustments, setInventoryDestructions, inventoryDestructions, setQueue, 
    setCashCarryByStore, cashCarryByStore, setCashBoxInput, setSharesInput, setActualRemainingInput, 
    setSettlementNoteInput, orderReceipts, setDeletedOrderKeys, deletedOrderKeysRef, 
    setSelectedOrderInvoice, setSelectedSettlementDetail, setSelectedExpenseDetails, 
    setIsTodayPurchasesInvoiceOpen, setExpenseCategoryOptions, expenseCategoryOptions, 
    expenseCategoryInput, setExpenseCategoryInput, expenseFilterCategory, setExpenseFilterCategory, 
    setPurchaseInvoiceDateInput, setActivePurchaseInvoiceDate, setPurchaseInvoiceNotesByKey, 
    purchaseInvoiceNotesByKey, setPurchaseInvoiceNoteInput, setTawasiCapitalInput, 
    setTawasiSellPriceInput, setTawasiNoteInput, setSupplyPaymentAmountInput, 
    setSupplyPaymentNoteInput, setProducts, products, setProductOrderByStore, productOrderByStore, 
    setTodaySupplyInputs, setEmployees, employees, setEmployeeAbsences, employeeAbsences, 
    setEmployeeWithdrawals, employeeWithdrawals, setEmployeeNameInput, setEmployeeWeeklySalaryInput, 
    setEmployeePayrollWeekStartDayInput, setEmployeeEditingId, setAbsenceEmployeeIdInput, 
    absenceEmployeeIdInput, setWithdrawalEmployeeIdInput, withdrawalEmployeeIdInput, 
    setSettlementActualInputs, setSelectedInventoryDestructionProductId, 
    setInventoryDestructionQuantityInput, setInventoryDestructionNoteInput, 
    setInventoryDestructionInputs, setInventoryDestructionNoteInputs, setIsMobileNavOpen, 
    setIsMobileNavVisible, isMobileNavVisible, mobileNavTranslateX, mobileNavBackdropOpacity, isAdmin, 
    isCashier, assignedStoreId, navItems, selectedStoreEmployees, effectiveExpenseCategoryOptions, 
    flushPendingOrderSyncMarks, enqueueJob, validateSession, 
  });

  useSyncLifecycle({
    session, isOnline, syncRetryDelayMsRef, nextSyncAttemptAtRef, syncWasAvailableRef, syncQueueRef, 
    setSyncRetryTick, syncRetryTick, queue, syncQueue, 
  });

  const {
    pushPadToken, backspacePad, clearPad, applyDiscountFromPad, activateMultiply, activateAmountMode, 
    roundPadValue, 
  } = usePosKeypad({
    isOnline, setStatusMessage, setStores, selectedStoreId, setDiscountInput, setPosPadInput, 
    posPadInput, setPendingMultiplier, setPendingAmountValue, setCashCarryByStore, setCashBoxInput, 
    authToken, isCashier, assignedStoreId, logout, 
  });

  const {
    updateCashBoxInput, updateSharesInput, 
  } = useSettlementInputActions({
    setCashBoxInput, setSharesInput, 
  });

  const {
    addProductToCart, addMiscAmountToCart, addIceCreamAmountToCart, addRentAmountToCart, 
  } = useCartActions({
    setStatusMessage, setCart, posPadInput, setPosPadInput, pendingMultiplier, setPendingMultiplier, 
    pendingAmountValue, setPendingAmountValue, products, 
  });

  const {
    addTawasiSupplyFromPad, 
  } = useTawasiPadAction({
    session, isBuildingOrderRef, setStatusMessage, selectedStoreId, setOrders, posPadInput, 
    setPosPadInput, setPendingMultiplier, setPendingAmountValue, setIsRefundMode, isCashier, 
    assignedStoreId, persistOrders, releaseOrderBuildLock, enqueueJob, 
  });

  const {
    handlePosProductDragEnd, decreaseProductInCart, cancelCurrentOrder, submitOrder, 
  } = useOrderActions({
    session, isBuildingOrderRef, setStatusMessage, selectedStoreId, setOrders, setCart, cart, 
    setDiscountInput, discountInput, setPosPadInput, setPendingMultiplier, setPendingAmountValue, 
    setIsRefundMode, isRefundMode, setProductOrderByStore, isCashier, assignedStoreId, subtotal, total, 
    persistOrders, releaseOrderBuildLock, enqueueJob, 
  });

  const {
    submitDailySettlement, 
  } = useSettlementActions({
    session, isOnline, setStatusMessage, selectedStoreId, setOrders, setDailySettlements, 
    setCashCarryByStore, cashBoxInput, setCashBoxInput, sharesInput, setSharesInput, 
    actualRemainingInput, setActualRemainingInput, settlementNoteInput, setSettlementNoteInput, 
    products, setSettlementActualInputs, setSelectedInventoryDestructionProductId, 
    setInventoryDestructionQuantityInput, setInventoryDestructionNoteInput, 
    setInventoryDestructionInputs, setInventoryDestructionNoteInputs, authToken, isCashier, 
    assignedStoreId, settlementCycleStartIso, carryInAmount, ordersInCurrentCycle, 
    expensesInCurrentCycle, purchasesInCurrentCycle, withdrawalsInCurrentCycle, productSupplyRows, 
    todayExpensesTotal, todayPurchasesTotal, todayTawasiTotal, todayEmployeeWithdrawalsTotal, 
    pieceStockAuditRows, settlementSalesTotalWithAudit, settlementRefundTotalWithAudit, 
    settlementExpectedRevenueAmount, logout, persistOrders, submitOrderWithReceipt, 
    markSettlementSynced, removeSettlementAdjustmentOrders, upsertRemoteSettlement, enqueueJob, 
    refreshStoresData, refreshOrdersData, refreshDailySettlementsData, refreshDashboardData, 
  });

  const {
    resetExpenseForm, pickExpenseImage, clearExpenseImage, addExpenseCategoryOption, beginExpenseEdit, 
    saveExpense, deleteExpenseRecord, 
  } = useExpenseActions({
    session, setActiveScreen, isOnline, setStatusMessage, selectedStoreId, setExpenses, expenses, 
    setSelectedExpenseDetails, selectedExpenseDetails, setExpenseEditingId, expenseEditingId, 
    setExpenseDateInput, expenseDateInput, setExpenseCategoryOptions, setExpenseCategoryInput, 
    expenseCategoryInput, newExpenseCategoryLabelInput, setNewExpenseCategoryLabelInput, 
    setExpenseDescriptionInput, expenseDescriptionInput, setExpenseAmountInput, expenseAmountInput, 
    setExpenseNoteInput, expenseNoteInput, setExpenseImageLocalUri, expenseImageLocalUri, 
    isPickingExpenseImage, setIsPickingExpenseImage, authToken, isAdmin, isCashier, canManageExpenses, 
    assignedStoreId, settlementCycleStartClosureId, effectiveExpenseCategoryOptions, markExpenseSynced, 
    enqueueJob, refreshExpensesData, 
  });

  const {
    resetProductForm, openProductCreateForm, beginProductEdit, saveProductDefinition, 
    deleteProductDefinition, 
  } = useProductActions({
    isOnline, setStatusMessage, selectedStoreId, setCart, products, setProducts, 
    setProductOrderByStore, setTodaySupplyInputs, setIsProductFormOpen, setProductEditingId, 
    productEditingId, setNewProductNameInput, newProductNameInput, setNewProductUnitType, 
    newProductUnitType, setNewProductSellPriceInput, newProductSellPriceInput, 
    setNewProductCostPriceInput, newProductCostPriceInput, setNewProductExcludeFromPurchaseInvoice, 
    newProductExcludeFromPurchaseInvoice, setSettlementActualInputs, authToken, isAdmin, 
    canManageInventory, logout, markProductSynced, enqueueJob, refreshProductsData, 
  });

  const {
    updateTodaySupplyInput, receiveTodaySupplies, registerStockOnlySupply, registerTawasiSupply, 
    registerSupplyPayment, deletePurchaseRecord, 
  } = usePurchaseActions({
    session, isOnline, isSavingTawasi, setIsSavingTawasi, isSavingSupplyPayment, 
    setIsSavingSupplyPayment, pendingPurchaseDeleteIds, setPendingPurchaseDeleteIds, setStatusMessage, 
    selectedStoreId, setPurchases, purchases, tawasiCapitalInput, setTawasiCapitalInput, 
    tawasiSellPriceInput, setTawasiSellPriceInput, tawasiNoteInput, setTawasiNoteInput, 
    supplyPaymentAmountInput, setSupplyPaymentAmountInput, supplyPaymentNoteInput, 
    setSupplyPaymentNoteInput, setTodaySupplyInputs, todaySupplyInputs, authToken, isCashier, 
    canManageInventory, assignedStoreId, productSupplyRows, logout, persistArrayDeferred, 
    markPurchaseSynced, upsertRemotePurchase, removeRemotePurchase, enqueueJob, 
  });

  const {
    resetEmployeeForm, beginEmployeeEdit, addEmployeeDefinition, addEmployeeAbsence, 
    addEmployeeWithdrawal, removeEmployeeAbsence, removeEmployeeWithdrawal, 
  } = useEmployeeActions({
    setStatusMessage, selectedStoreId, employees, setEmployees, employeeAbsences, setEmployeeAbsences, 
    setEmployeeWithdrawals, employeeWithdrawals, setEmployeeNameInput, employeeNameInput, 
    setEmployeeWeeklySalaryInput, employeeWeeklySalaryInput, setEmployeePayrollWeekStartDayInput, 
    employeePayrollWeekStartDayInput, setEmployeeEditingId, employeeEditingId, 
    setAbsenceEmployeeIdInput, absenceEmployeeIdInput, absenceDateInput, absenceNoteInput, 
    setAbsenceNoteInput, setWithdrawalEmployeeIdInput, withdrawalEmployeeIdInput, withdrawalDateInput, 
    withdrawalAmountInput, setWithdrawalAmountInput, withdrawalNoteInput, setWithdrawalNoteInput, 
    isCashier, canManageInventory, assignedStoreId, selectedStoreEmployees, todayDate, enqueueJob, 
  });

  const {
    updateSettlementActualInput, updateInventoryDestructionInput, updateInventoryDestructionNoteInput, 
    updateInventoryDestructionQuantityInput, recordInventoryDestruction, commitInventoryAdjustment, 
  } = useInventoryActions({
    session, isOnline, setStatusMessage, selectedStoreId, setInventoryAdjustments, 
    setInventoryDestructions, setQueue, products, setSettlementActualInputs, settlementActualInputs, 
    selectedInventoryDestructionProductId, setSelectedInventoryDestructionProductId, 
    setInventoryDestructionQuantityInput, inventoryDestructionQuantityInput, 
    inventoryDestructionNoteInput, setInventoryDestructionNoteInput, setInventoryDestructionInputs, 
    setInventoryDestructionNoteInputs, authToken, isAdmin, isCashier, canManageInventory, 
    assignedStoreId, productSupplyRows, logout, persistSyncQueue, markInventoryAdjustmentSynced, 
    markInventoryDestructionSynced, upsertRemoteInventoryAdjustment, upsertRemoteInventoryDestruction, 
    enqueueJob, 
  });

  const {
    exportExpensesData, exportPurchasesData, exportPurchaseInvoicePdf, 
  } = useExportActions({
    setStatusMessage, activePurchaseInvoiceDate, selectedStore, toExpenseCategoryLabel, 
    filteredExpenseRows, filteredPurchaseRows, purchaseInvoiceRows, purchaseInvoicePaymentRows, 
    purchaseInvoiceProductRows, purchaseInvoiceTawasiRows, purchaseInvoiceTotal, 
    purchaseInvoicePaymentsTotal, purchaseInvoiceBalance, activePurchaseInvoiceTitle, 
    activePurchaseInvoiceNote, 
  });

  const appScreenContext = {
    Animated,
    BRAND_CATEGORY,
    BRAND_FULL,
    BRAND_NAME,
    Date,
    DateTimePicker,
    DraggableGrid,
    ICE_CREAM_CART_ITEM_ID,
    ICE_CREAM_CART_ITEM_NAME,
    Image,
    MISC_CART_ITEM_ID,
    MISC_CART_ITEM_NAME,
    Modal,
    Platform,
    Pressable,
    ScrollView,
    Text,
    TextInput,
    View,
    absenceDateInput,
    absenceEmployeeIdInput,
    absenceNoteInput,
    activateAmountMode,
    activateMultiply,
    activePosProductKey,
    activeScreen,
    activeScreenLabel,
    actualRemainingInput,
    addEmployeeAbsence,
    addEmployeeDefinition,
    addEmployeeWithdrawal,
    addExpenseCategoryOption,
    addIceCreamAmountToCart,
    addMiscAmountToCart,
    addProductToCart,
    addRentAmountToCart,
    addTawasiSupplyFromPad,
    adminCashboxWithdrawalAmountInput,
    adminCashboxWithdrawalNoteInput,
    adminCashboxWithdrawals,
    adminDatePickerTarget,
    adminDatePickerValue,
    adminDashboardAllStoresKey: ADMIN_DASHBOARD_ALL_STORES,
    adminDashboardStoreId,
    adminFromDateInput,
    adminProductSalesDatePickerTarget,
    adminProductSalesDatePickerValue,
    adminProductSalesFromInput,
    adminProductSalesRows,
    adminProductSalesToInput,
    adminToDateInput,
    applyDiscountFromPad,
    assignedStoreId,
    auditNetSalesAmount,
    backspacePad,
    beginExpenseEdit,
    beginEmployeeEdit,
    beginProductEdit,
    canManageExpenses,
    canManageInventory,
    canSwitchStore,
    cancelCurrentOrder,
    carryInAmount,
    cart,
    cashBoxInput,
    clearAdminDateFilters,
    clearAdminProductSalesDateFilters,
    clearExpenseImage,
    clearPad,
    clearPurchaseDateFilters,
    commitInventoryAdjustment,
    closeAdminDatePicker,
    closeAdminProductSalesDatePicker,
    closePurchaseDatePicker,
    closeMobileNav,
    closeTodayPurchasesInvoice,
    confirmAdminDatePicker,
    confirmAdminProductSalesDatePicker,
    confirmPurchaseDatePicker,
    dashboardSummaries: visibleDashboardSummaries,
    decreaseProductInCart,
    deleteExpenseRecord,
    deleteProductDefinition,
    deletePurchaseRecord,
    discountInput,
    effectiveDashboardTotals,
    effectiveExpenseCategoryOptions,
    employeeNameInput,
    employeeEditingId,
    employeePayrollWeekStartDayInput,
    employeeWeeklySalaryInput,
    employeeWeeklySnapshots,
    expenseAmountInput,
    expenseCategoryInput,
    expenseDateInput,
    expenseDescriptionInput,
    expenseEditingId,
    expenseFilterCategory,
    expenseFilterFrom,
    expenseFilterText,
    expenseFilterTo,
    expenseImageLocalUri,
    expenseNoteInput,
    expenses,
    exportExpensesData,
    exportPurchaseInvoicePdf,
    exportPurchasesData,
    filteredExpenseRows,
    filteredPurchaseRows,
    formatMoney,
    formatQuantity,
    handlePosProductDragEnd,
    isAdmin,
    isDesktop,
    isLoggingIn,
    isMobileNavOpen,
    isMobileNavVisible,
    isOnline,
    isPickingExpenseImage,
    isPosProductReordering,
    isPosSplit,
    isProductFormOpen,
    isRefundMode,
    isRefreshingActiveScreen,
    isSavingSupplyPayment,
    isSavingTawasi,
    isSubmittingOrder,
    isTodayPurchasesInvoiceOpen,
    isSyncing,
    loginUser,
    logout,
    mergedOrderRows,
    mergedSettlementRows,
    settlementArchiveRows,
    mobileNavBackdropOpacity,
    mobileNavDrawerWidth,
    mobileNavItems,
    mobileNavTranslateX,
    navItems,
    newExpenseCategoryLabelInput,
    newProductCostPriceInput,
    newProductExcludeFromPurchaseInvoice,
    newProductNameInput,
    newProductSellPriceInput,
    newProductUnitType,
    onAdminDatePickerChange,
    onAdminProductSalesDatePickerChange,
    onPurchaseDatePickerChange,
    openAdminDatePicker,
    openAdminProductSalesDatePicker,
    openExpenseDetails,
    openProductCreateForm,
    openPurchaseDatePicker,
    openSelectedPurchasesInvoice,
    openSettlementDetails,
    openTodayPurchasesInvoice,
    orders,
    padAmountPreview,
    passwordInput,
    pendingPurchaseDeleteIds,
    pendingMultiplier,
    pickExpenseImage,
    pieceStockAuditRows,
    posPadInput,
    posProductColumns,
    posProductGridData,
    posProductItemHeight,
    posProducts,
    productEditingId,
    productSalesSummaryRows,
    purchaseProductSalesSummaryRows,
    productSupplyRows,
    purchaseFilterFrom,
    purchaseFilterProduct,
    purchaseFilterTo,
    purchaseDatePickerTarget,
    purchaseDatePickerInputValue,
    purchaseDatePickerValue,
    purchaseHistorySummaryRows,
    purchaseInvoiceDateInput,
    purchaseInvoiceNoteInput,
    purchaseInvoiceTitle: activePurchaseInvoiceTitle,
    payrollWeekdayOptions: PAYROLL_WEEKDAY_OPTIONS,
    purchases,
    pushPadToken,
    queue,
    receiveTodaySupplies,
    recentAbsenceRows,
    recentWithdrawalRows,
    refreshDailySettlementsData,
    refreshDashboardData,
    refreshAdminCashboxWithdrawalsData,
    refreshAdminProductSalesData,
    refreshEmployeesData,
    refreshExpensesData,
    refreshInventoryData,
    refreshOrdersData,
    refreshProductsData,
    refreshPurchasesData,
    refreshActiveScreenData,
    refreshSettlementData,
    recordInventoryDestruction,
    registerStockOnlySupply,
    registerTawasiSupply,
    registerSupplyPayment,
    removeEmployeeAbsence,
    removeEmployeeWithdrawal,
    resetExpenseForm,
    resetEmployeeForm,
    resetProductForm,
    roundPadValue,
    saveExpense,
    saveProductDefinition,
    selectedAdminCashboxRemainingAmount,
    selectedAdminProductSalesProduct,
    selectedAdminProductSalesProductId,
    selectedAdminProductSalesRow,
    selectedExpenseDetails,
    selectedInventoryDestructionProductId,
    selectedOrderInvoice,
    selectedSettlementDetail,
    selectedStore,
    selectedStoreEmployees,
    selectedStoreId,
    session,
    setAbsenceDateInput,
    setAbsenceEmployeeIdInput,
    setAbsenceNoteInput,
    setActivePosProductKey,
    setActiveScreen,
    setActualRemainingInput,
    setAdminCashboxWithdrawalNoteInput,
    setAdminDashboardStoreId,
    setSelectedAdminProductSalesProductId,
    setDiscountInput,
    setEmployeeNameInput,
    setEmployeePayrollWeekStartDayInput,
    setEmployeeWeeklySalaryInput,
    setExpenseAmountInput,
    setExpenseCategoryInput,
    setExpenseDateInput,
    setExpenseDescriptionInput,
    setExpenseFilterCategory,
    setExpenseFilterFrom,
    setExpenseFilterText,
    setExpenseFilterTo,
    setExpenseNoteInput,
    setIsPosProductReordering,
    setIsRefundMode,
    setNewExpenseCategoryLabelInput,
    setNewProductCostPriceInput,
    setNewProductExcludeFromPurchaseInvoice,
    setNewProductNameInput,
    setNewProductSellPriceInput,
    setNewProductUnitType,
    setPasswordInput,
    setPurchaseFilterFrom,
    setPurchaseFilterProduct,
    setPurchaseFilterTo,
    setPurchaseInvoiceDateInput,
    setSelectedExpenseDetails,
    setSelectedInventoryDestructionProductId,
    setSelectedOrderInvoice,
    setSelectedSettlementDetail,
    setSelectedStoreId,
    setInventoryDestructionNoteInput,
    setSettlementNoteInput,
    setStatusMessage,
    setTawasiCapitalInput,
    setTawasiNoteInput,
    setTawasiSellPriceInput,
    setSupplyPaymentAmountInput,
    setSupplyPaymentNoteInput,
    setUsernameInput,
    setWithdrawalAmountInput,
    setWithdrawalDateInput,
    setWithdrawalEmployeeIdInput,
    setWithdrawalNoteInput,
    settlementActualInputs,
    inventoryDestructionQuantityInput,
    inventoryDestructionNoteInput,
    inventoryDestructionInputs,
    inventoryDestructionNoteInputs,
    settlementCarryForwardAmount,
    settlementCycleStartIso,
    settlementDifferenceAmount,
    settlementExpectedRevenueAmount,
    settlementInventoryDestructionRows,
    settlementNetSalesWithAudit,
    settlementNoteInput,
    settlementOverDistributedAmount,
    settlementProductSalesSummaryRows,
    settlementRefundTotalWithAudit,
    settlementSalesTotalWithAudit,
    sharesInput,
    showPageSwitchControls,
    statusMessage,
    stores,
    styles,
    submitAdminCashboxWithdrawal,
    submitDailySettlement,
    submitOrder,
    subtotal,
    tawasiCapitalInput,
    tawasiNoteInput,
    tawasiSellPriceInput,
    supplyPaymentAmountInput,
    supplyPaymentNoteInput,
    toExpenseCategoryLabel,
    toOrderStatusLabel,
    toPaymentMethodLabel,
    toShortDate,
    todayEmployeeWithdrawalsTotal,
    todayDate,
    todayExpectedRemaining,
    todayExpensesTotal,
    todayNetSales,
    activePurchaseInvoiceDate,
    purchaseInvoiceRows,
    purchaseInvoiceTotal,
    purchaseInvoiceProductRows,
    purchaseInvoiceTawasiRows,
    purchaseInvoicePaymentRows,
    purchaseInvoicePaymentsTotal,
    purchaseInvoiceBalance,
    todayPurchasesTotal: todaySupplyPurchasesTotal,
    todaySupplyPurchasesTotal,
    todayTawasiTotal,
    todayRefundTotal,
    todaySalesTotal,
    todaySupplyInputs,
    toggleMobileNav,
    total,
    updateAdminCashboxWithdrawalAmountInput,
    updateCashBoxInput,
    updateInventoryDestructionInput,
    updateInventoryDestructionNoteInput,
    updateInventoryDestructionQuantityInput,
    updateSettlementActualInput,
    updatePurchaseDatePickerInputValue,
    updateSharesInput,
    updatePurchaseInvoiceNoteInput,
    updateTodaySupplyInput,
    usernameInput,
    weekEndDate,
    weekStartDate,
    withdrawalAmountInput,
    withdrawalDateInput,
    withdrawalEmployeeIdInput,
    withdrawalNoteInput,
  };

  const appShellContext = useMemo(
    () => ({
      BRAND_CATEGORY,
      BRAND_FULL,
      BRAND_NAME,
      Pressable,
      activeScreen,
      activeScreenLabel,
      assignedStoreId,
      canSwitchStore,
      formatMoney,
      isAdmin,
      isDesktop,
      isMobileNavOpen,
      isOnline,
      lastTwoCompletedSalesOrders,
      logout,
      navItems,
      selectedStoreId,
      session,
      setActiveScreen,
      setSelectedStoreId,
      showPageSwitchControls,
      stores,
      toggleMobileNav,
    }),
    [
      activeScreen,
      activeScreenLabel,
      assignedStoreId,
      canSwitchStore,
      isAdmin,
      isDesktop,
      isMobileNavOpen,
      isOnline,
      lastTwoCompletedSalesOrders,
      logout,
      navItems,
      selectedStoreId,
      session,
      showPageSwitchControls,
      stores,
      toggleMobileNav,
    ],
  );

  return {
    appScreenContext,
    appShellContext,
    isBootstrapping,
    session,
    playTapSound,
    isDesktop,
    isPortraitMobile,
    swipePanResponder,
    isPosProductReordering,
    isRefreshingActiveScreen,
    refreshActiveScreenData,
  };
}
