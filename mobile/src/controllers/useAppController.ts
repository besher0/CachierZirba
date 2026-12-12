import { useAudioPlayer } from "expo-audio";
import AsyncStorage from "@react-native-async-storage/async-storage";
import DateTimePicker from "@react-native-community/datetimepicker";
import NetInfo from "@react-native-community/netinfo";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { DraggableGrid } from "react-native-draggable-grid";
import { Animated, AppState, Image, InteractionManager, Modal, Platform, ScrollView, Text, TextInput, useWindowDimensions, View } from "react-native";
import { API_BASE_URL, DEFAULT_EXPENSE_CATEGORY_OPTIONS, FALLBACK_STORES, PRODUCT_CATALOG, STORAGE_KEYS } from "../config";
import { ApiError, fetchMe, reconcileOrders, login, postCashboxWithdrawal, postOrder } from "../services/api";
import { ApiCashboxWithdrawal, ApiDailySettlement, ApiExpense, ApiInventoryAdjustment, ApiInventoryDestruction, ApiInventoryStockRow, ApiOrder, ApiProductSalesSummaryRow, ApiPurchase, AppScreenKey, AuthSession, CartItem, CreateCashboxWithdrawalPayload, CreateOrderPayload, DashboardResponse, DashboardStoreSummary, Employee, EmployeeAbsenceEntry, EmployeeWithdrawalEntry, ExpenseCategory, LocalDailySettlement, LocalExpense, LocalInventoryAdjustment, LocalInventoryDestruction, LocalOrder, LocalProduct, LocalPurchase, LoginPayload, ProductTemplate, Store, SyncJob } from "../types";
import { toIsoDateOnlyInTimeZone } from "../utils/businessDate";
import { styles } from "../views/appStyles";
import { recoverPendingCreateJobs } from "./syncQueueRecovery";
import { createDeferredArrayWriter } from "./deferredArrayWriter";
import { confirmedMissing, createOrderReceiptStore, deliverOrderWithReceipt, knownOrderIds, orderJobIdentity, orderKey, ORDER_CHECK_BATCH, removeAcknowledgedOrderJobs, removeConfirmedOrders, type OrderIdentity } from "./orderDeletionSync";
import { SYNC_RETRY_BASE_DELAY_MS } from "./syncQueueRetry";
import { Pressable } from "../components/TapPressable";
import { BRAND_CATEGORY, BRAND_FULL, BRAND_NAME, CLICK_SOUND_SOURCE, ExpenseCategoryOption, ExpenseRow, ICE_CREAM_CART_ITEM_ID, ICE_CREAM_CART_ITEM_NAME, MISC_CART_ITEM_ID, MISC_CART_ITEM_NAME, OrderHistoryRow, PRODUCT_ORDER_STORAGE_KEY, SettlementDayDetail, addDays, buildProductsFromHistory, extractApiMessage, formatMoney, formatQuantity, isLikelyNetworkError, loadArray, loadObject, makeId, mergeExpenseCategoryOptions, normalizeExpenseCategoryValue, normalizeIsoTimestamp, normalizeNumericInputText, normalizePayrollWeekStartDay, parseNumberInput, saveArray, saveObject, toExpenseCategoryFallbackLabel, toIsoDateOnly, toLocalProduct, toOrderStatusLabel, toPaymentMethodLabel, toShortDate } from "../support/appSupport";
import { ADMIN_DASHBOARD_ALL_STORES, DEFAULT_ADMIN_PRODUCT_SALES_LOOKBACK_DAYS, DEFAULT_PAYROLL_WEEK_START_DAY, PAYROLL_WEEKDAY_OPTIONS, RefreshTimestamps, ActiveScreenRefreshOptions, correctCachedPurchaseDate, toBusinessDateFromTimestamp, correctPurchaseSyncJobDate, normalizeLocalEmployeePayrollDay } from "./controllerShared";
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

  const [isBootstrapping, setIsBootstrapping] = useState(true);
  const [session, setSession] = useState<AuthSession | null>(null);

  const [usernameInput, setUsernameInput] = useState("");
  const [passwordInput, setPasswordInput] = useState("");
  const [isLoggingIn, setIsLoggingIn] = useState(false);

  const [activeScreen, setActiveScreen] = useState<AppScreenKey>("pos");
  const [isOnline, setIsOnline] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);
  const isSubmittingOrder = false;
  const [isRefreshingActiveScreen, setIsRefreshingActiveScreen] =
    useState(false);
  const [isSavingTawasi, setIsSavingTawasi] = useState(false);
  const [isSavingSupplyPayment, setIsSavingSupplyPayment] = useState(false);
  const [pendingPurchaseDeleteIds, setPendingPurchaseDeleteIds] = useState<
    Record<string, true>
  >({});
  const isSyncingRef = useRef(false);
  const activeScreenRef = useRef<AppScreenKey>("pos");
  const isBuildingOrderRef = useRef(false);
  const inFlightSyncJobIdsRef = useRef<Set<string>>(new Set());
  const syncRetryDelayMsRef = useRef(SYNC_RETRY_BASE_DELAY_MS);
  const nextSyncAttemptAtRef = useRef(0);
  const syncWasAvailableRef = useRef(false);
  const syncQueueRef = useRef<() => Promise<void>>(async () => {});
  const [syncRetryTick, setSyncRetryTick] = useState(0);
  const pendingOrderSyncMarkIdsRef = useRef<Set<string>>(new Set());
  const reportOrdersSyncVersionRef = useRef(0);
  const heavyReportScreenVersionRef = useRef(0);
  const hasLoadedCashCarryRef = useRef(false);
  const refreshTimestampsRef = useRef<RefreshTimestamps>({});
  const resourceRefreshPromisesRef = useRef<Map<string, Promise<boolean>>>(
    new Map(),
  );
  const settlementRefreshPromiseRef = useRef<{
    key: string;
    promise: Promise<boolean>;
  } | null>(null);
  const latestRemoteSettlementCycleRef = useRef<{
    closedAt: string | null;
    clientClosureId: string | null;
    businessDate: string | null;
  }>({
    closedAt: null,
    clientClosureId: null,
    businessDate: null,
  });
  const activeScreenRefreshPromiseRef = useRef<{
    key: string;
    promise: Promise<void>;
  } | null>(null);
  const refreshActiveScreenDataRef = useRef<
    (options?: ActiveScreenRefreshOptions) => Promise<void>
  >(async () => {});
  const appStateRef = useRef(AppState.currentState);
  const [statusMessage, setStatusMessage] = useState("جاهز للعمل.");

  const [stores, setStores] = useState<Store[]>([]);
  const [selectedStoreId, setSelectedStoreId] = useState("");

  const [orders, setOrders] = useState<LocalOrder[]>([]);
  const [reportOrders, setReportOrders] = useState<LocalOrder[]>([]);
  const [heavyReportScreen, setHeavyReportScreen] =
    useState<AppScreenKey>("pos");
  const [dailySettlements, setDailySettlements] = useState<
    LocalDailySettlement[]
  >([]);
  const [expenses, setExpenses] = useState<LocalExpense[]>([]);
  const [purchases, setPurchases] = useState<LocalPurchase[]>([]);
  const [inventoryAdjustments, setInventoryAdjustments] = useState<
    LocalInventoryAdjustment[]
  >([]);
  const [inventoryDestructions, setInventoryDestructions] = useState<
    LocalInventoryDestruction[]
  >([]);
  const [queue, setQueue] = useState<SyncJob[]>([]);

  activeScreenRef.current = activeScreen;

  const [cart, setCart] = useState<CartItem[]>([]);
  const [discountInput, setDiscountInput] = useState("0");
  const [posPadInput, setPosPadInput] = useState("");
  const [pendingMultiplier, setPendingMultiplier] = useState<number | null>(
    null,
  );
  const [pendingAmountValue, setPendingAmountValue] = useState<number | null>(
    null,
  );
  const [cashCarryByStore, setCashCarryByStore] = useState<
    Record<string, number>
  >({});
  const [isRefundMode, setIsRefundMode] = useState(false);
  const [isPosProductReordering, setIsPosProductReordering] = useState(false);
  const [activePosProductKey, setActivePosProductKey] = useState<string | null>(
    null,
  );

  const [cashBoxInput, setCashBoxInput] = useState("");
  const [sharesInput, setSharesInput] = useState("");
  const [actualRemainingInput, setActualRemainingInput] = useState("");
  const [settlementNoteInput, setSettlementNoteInput] = useState("");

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

  const [expenseEditingId, setExpenseEditingId] = useState<string | null>(null);
  const [expenseDateInput, setExpenseDateInput] = useState(
    toIsoDateOnly(new Date()),
  );
  const [expenseCategoryOptions, setExpenseCategoryOptions] = useState<
    ExpenseCategoryOption[]
  >(DEFAULT_EXPENSE_CATEGORY_OPTIONS);
  const [expenseCategoryInput, setExpenseCategoryInput] =
    useState<ExpenseCategory>("CLEANING");
  const [newExpenseCategoryLabelInput, setNewExpenseCategoryLabelInput] =
    useState("");
  const [expenseDescriptionInput, setExpenseDescriptionInput] = useState("");
  const [expenseAmountInput, setExpenseAmountInput] = useState("");
  const [expenseNoteInput, setExpenseNoteInput] = useState("");
  const [expenseImageLocalUri, setExpenseImageLocalUri] = useState<
    string | null
  >(null);
  const [isPickingExpenseImage, setIsPickingExpenseImage] = useState(false);
  const [expenseFilterCategory, setExpenseFilterCategory] = useState<
    "ALL" | ExpenseCategory
  >("ALL");
  const [expenseFilterFrom, setExpenseFilterFrom] = useState("");
  const [expenseFilterTo, setExpenseFilterTo] = useState("");
  const [expenseFilterText, setExpenseFilterText] = useState("");

  const [purchaseFilterProduct, setPurchaseFilterProduct] = useState("");
  const [purchaseFilterFrom, setPurchaseFilterFrom] = useState("");
  const [purchaseFilterTo, setPurchaseFilterTo] = useState("");
  const [purchaseInvoiceDateInput, setPurchaseInvoiceDateInput] = useState(
    () => toIsoDateOnlyInTimeZone(new Date()),
  );
  const [activePurchaseInvoiceDate, setActivePurchaseInvoiceDate] = useState(
    () => toIsoDateOnlyInTimeZone(new Date()),
  );
  const [purchaseInvoiceNotesByKey, setPurchaseInvoiceNotesByKey] = useState<
    Record<string, string>
  >({});
  const [purchaseInvoiceNoteInput, setPurchaseInvoiceNoteInput] =
    useState("");
  const [tawasiCapitalInput, setTawasiCapitalInput] = useState("");
  const [tawasiSellPriceInput, setTawasiSellPriceInput] = useState("");
  const [tawasiNoteInput, setTawasiNoteInput] = useState("");
  const [supplyPaymentAmountInput, setSupplyPaymentAmountInput] = useState("");
  const [supplyPaymentNoteInput, setSupplyPaymentNoteInput] = useState("");
  const [products, setProducts] = useState<LocalProduct[]>(
    PRODUCT_CATALOG.map((item) => toLocalProduct(item)),
  );
  const [productOrderByStore, setProductOrderByStore] = useState<
    Record<string, string[]>
  >({});
  const [todaySupplyInputs, setTodaySupplyInputs] = useState<
    Record<string, string>
  >({});
  const [isProductFormOpen, setIsProductFormOpen] = useState(false);
  const [productEditingId, setProductEditingId] = useState<string | null>(null);
  const [newProductNameInput, setNewProductNameInput] = useState("");
  const [newProductUnitType, setNewProductUnitType] =
    useState<ProductTemplate["unitType"]>("PIECE");
  const [newProductSellPriceInput, setNewProductSellPriceInput] = useState("");
  const [newProductCostPriceInput, setNewProductCostPriceInput] = useState("");
  const [
    newProductExcludeFromPurchaseInvoice,
    setNewProductExcludeFromPurchaseInvoice,
  ] = useState(false);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [employeeAbsences, setEmployeeAbsences] = useState<
    EmployeeAbsenceEntry[]
  >([]);
  const [employeeWithdrawals, setEmployeeWithdrawals] = useState<
    EmployeeWithdrawalEntry[]
  >([]);
  const [employeeNameInput, setEmployeeNameInput] = useState("");
  const [employeeWeeklySalaryInput, setEmployeeWeeklySalaryInput] =
    useState("");
  const [employeePayrollWeekStartDayInput, setEmployeePayrollWeekStartDayInput] =
    useState(DEFAULT_PAYROLL_WEEK_START_DAY);
  const [employeeEditingId, setEmployeeEditingId] = useState<string | null>(
    null,
  );
  const [absenceEmployeeIdInput, setAbsenceEmployeeIdInput] = useState("");
  const [absenceDateInput, setAbsenceDateInput] = useState(
    toIsoDateOnly(new Date()),
  );
  const [absenceNoteInput, setAbsenceNoteInput] = useState("");
  const [withdrawalEmployeeIdInput, setWithdrawalEmployeeIdInput] =
    useState("");
  const [withdrawalDateInput, setWithdrawalDateInput] = useState(
    toIsoDateOnly(new Date()),
  );
  const [withdrawalAmountInput, setWithdrawalAmountInput] = useState("");
  const [withdrawalNoteInput, setWithdrawalNoteInput] = useState("");
  const [settlementActualInputs, setSettlementActualInputs] = useState<
    Record<string, string>
  >({});
  const [selectedInventoryDestructionProductId, setSelectedInventoryDestructionProductId] =
    useState("");
  const [inventoryDestructionQuantityInput, setInventoryDestructionQuantityInput] =
    useState("");
  const [inventoryDestructionNoteInput, setInventoryDestructionNoteInput] =
    useState("");
  const [inventoryDestructionInputs, setInventoryDestructionInputs] = useState<
    Record<string, string>
  >({});
  const [inventoryDestructionNoteInputs, setInventoryDestructionNoteInputs] =
    useState<Record<string, string>>({});
  const [adminFromDateInput, setAdminFromDateInput] = useState("");
  const [adminToDateInput, setAdminToDateInput] = useState("");
  const [adminDashboardStoreId, setAdminDashboardStoreId] = useState(
    ADMIN_DASHBOARD_ALL_STORES,
  );
  const [
    adminCashboxWithdrawalAmountInput,
    setAdminCashboxWithdrawalAmountInput,
  ] = useState("");
  const [adminCashboxWithdrawalNoteInput, setAdminCashboxWithdrawalNoteInput] =
    useState("");
  const [adminDatePickerTarget, setAdminDatePickerTarget] = useState<
    "from" | "to" | null
  >(null);
  const [adminDatePickerValue, setAdminDatePickerValue] = useState(new Date());
  const [adminProductSalesFromInput, setAdminProductSalesFromInput] =
    useState(() =>
      toIsoDateOnly(
        addDays(new Date(), -DEFAULT_ADMIN_PRODUCT_SALES_LOOKBACK_DAYS),
      ),
    );
  const [adminProductSalesToInput, setAdminProductSalesToInput] = useState(() =>
    toIsoDateOnly(new Date()),
  );
  const [
    selectedAdminProductSalesProductId,
    setSelectedAdminProductSalesProductId,
  ] = useState("");
  const [
    adminProductSalesDatePickerTarget,
    setAdminProductSalesDatePickerTarget,
  ] = useState<"from" | "to" | null>(null);
  const [
    adminProductSalesDatePickerValue,
    setAdminProductSalesDatePickerValue,
  ] = useState(new Date());
  const [purchaseDatePickerTarget, setPurchaseDatePickerTarget] = useState<
    "from" | "to" | null
  >(null);
  const [purchaseDatePickerValue, setPurchaseDatePickerValue] =
    useState(new Date());
  const [isMobileNavOpen, setIsMobileNavOpen] = useState(false);
  const [isMobileNavVisible, setIsMobileNavVisible] = useState(false);
  const mobileNavTranslateX = useRef(new Animated.Value(420)).current;
  const mobileNavBackdropOpacity = useRef(new Animated.Value(0)).current;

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

  const subtotal = useMemo(
    () =>
      cart.reduce(
        (sum, item) => sum + (item.lineTotal ?? item.price * item.quantity),
        0,
      ),
    [cart],
  );

  const total = useMemo(() => {
    const discountValue = parseNumberInput(discountInput);
    return Math.max(subtotal - discountValue, 0);
  }, [discountInput, subtotal]);

  const padAmountPreview = useMemo(() => {
    if (pendingAmountValue && pendingAmountValue > 0) {
      return pendingAmountValue;
    }
    return null;
  }, [pendingAmountValue]);

  const {
    selectedStoreOrders, selectedStoreSettlements, selectedStoreExpenses, selectedStorePurchases, 
    selectedStoreEmployees, selectedStoreAbsences, selectedStoreWithdrawals, 
    selectedStoreRemoteSettlements, selectedStoreRemoteSettlementDates, todayDate, 
  } = useSelectedStoreData({
    isOnline, selectedStoreId, reportOrders, dailySettlements, expenses, purchases, deletedOrderKeys, 
    remoteSettlements, employees, employeeAbsences, employeeWithdrawals, 
  });

  const syncReportOrders = useCallback(
    (nextOrders: LocalOrder[], immediate = false) => {
      const version = reportOrdersSyncVersionRef.current + 1;
      reportOrdersSyncVersionRef.current = version;

      if (immediate) {
        setReportOrders(nextOrders);
        return;
      }

      InteractionManager.runAfterInteractions(() => {
        setTimeout(() => {
          if (reportOrdersSyncVersionRef.current === version) {
            setReportOrders(nextOrders);
          }
        }, 300);
      });
    },
    [],
  );

  useEffect(() => {
    syncReportOrders(orders, activeScreen !== "pos");
  }, [activeScreen, orders, syncReportOrders]);

  useEffect(() => {
    const version = heavyReportScreenVersionRef.current + 1;
    heavyReportScreenVersionRef.current = version;

    if (activeScreen === "pos") {
      setHeavyReportScreen("pos");
      return;
    }

    InteractionManager.runAfterInteractions(() => {
      setTimeout(() => {
        if (heavyReportScreenVersionRef.current === version) {
          setHeavyReportScreen(activeScreen);
        }
      }, 0);
    });
  }, [activeScreen]);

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

  const updateAdminCashboxWithdrawalAmountInput = (value: string) => {
    const normalized = normalizeNumericInputText(value);
    if (normalized && !/^\d*\.?\d*$/.test(normalized)) {
      return;
    }
    setAdminCashboxWithdrawalAmountInput(normalized);
  };

  const submitAdminCashboxWithdrawal = useCallback(async () => {
    if (!isAdmin || !authToken) {
      setStatusMessage("هذه العملية متاحة للإدارة فقط.");
      return;
    }

    if (!isOnline) {
      setStatusMessage("يجب توفر اتصال بالسيرفر لتسجيل سحب من الصندوق.");
      return;
    }

    const amount = Number(
      parseNumberInput(adminCashboxWithdrawalAmountInput).toFixed(2),
    );
    if (amount <= 0) {
      setStatusMessage("أدخل مبلغ سحب صحيح.");
      return;
    }

    if (amount > selectedAdminCashboxRemainingAmount) {
      setStatusMessage(
        `مبلغ السحب أكبر من المتبقي الفعلي: ${formatMoney(selectedAdminCashboxRemainingAmount)}.`,
      );
      return;
    }

    const payload: CreateCashboxWithdrawalPayload = {
      storeId: undefined,
      amount,
      note: adminCashboxWithdrawalNoteInput.trim() || undefined,
      withdrawnAt: new Date().toISOString(),
    };

    try {
      const withdrawal = await postCashboxWithdrawal(authToken, payload);
      setAdminCashboxWithdrawalAmountInput("");
      setAdminCashboxWithdrawalNoteInput("");
      await refreshDashboardData();
      setAdminCashboxWithdrawals((previous) =>
        [withdrawal, ...previous.filter((item) => item.id !== withdrawal.id)].sort(
          (a, b) => (b.withdrawnAt ?? "").localeCompare(a.withdrawnAt ?? ""),
        ),
      );
      setStatusMessage(
        `تم تسجيل سحب ${formatMoney(amount)} من الصندوق العام.`,
      );
    } catch (error: unknown) {
      if (error instanceof ApiError && error.status === 400) {
        setStatusMessage("تعذر تسجيل السحب: المبلغ أكبر من رصيد الصندوق المتاح.");
        return;
      }

      handleApiFailure(error, "تعذر تسجيل سحب الصندوق حالياً.");
    }
  }, [
    adminCashboxWithdrawalAmountInput,
    adminCashboxWithdrawalNoteInput,
    authToken,
    handleApiFailure,
    isAdmin,
    isOnline,
    refreshDashboardData,
    selectedAdminCashboxRemainingAmount,
  ]);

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

  const validateSession = useCallback(async () => {
    if (!authToken || !isOnline) {
      return;
    }

    try {
      const authUser = await fetchMe(authToken);
      setSession((previous) => {
        if (!previous) {
          return previous;
        }

        const sameUser =
          previous.user.id === authUser.id &&
          previous.user.username === authUser.username &&
          previous.user.role === authUser.role &&
          previous.user.displayName === authUser.displayName &&
          previous.user.storeId === authUser.storeId;

        if (sameUser) {
          return previous;
        }

        return {
          ...previous,
          user: authUser,
        };
      });

      if (authUser.role === "CASHIER" && authUser.storeId) {
        setSelectedStoreId(authUser.storeId);
      }
    } catch (error: unknown) {
      if (error instanceof ApiError && error.status === 401) {
        logout("انتهت الجلسة، سجّل الدخول من جديد.");
        return;
      }

      if (!isLikelyNetworkError(error)) {
        setStatusMessage("تعذر التحقق من الجلسة الحالية.");
      }
    }
  }, [authToken, isOnline, logout]);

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

  const loginUser = useCallback(async () => {
    const payload: LoginPayload = {
      username: usernameInput.trim(),
      password: passwordInput,
    };

    if (!payload.username || !payload.password) {
      setStatusMessage("أدخل اسم المستخدم وكلمة المرور أولاً.");
      return;
    }

    setIsLoggingIn(true);

    try {
      const authSession = await login(payload, {
        onNetworkRetry: ({ attempt, maxAttempts }) => {
          setStatusMessage(
            `ضعف اتصال بالسيرفر، إعادة المحاولة ${attempt}/${maxAttempts}...`,
          );
        },
      });
      setSession(authSession);
      setPasswordInput("");
      refreshTimestampsRef.current = {};
      void saveObject(STORAGE_KEYS.refreshTimestamps, {});
      setActiveScreen("pos");

      if (authSession.user.role === "CASHIER" && authSession.user.storeId) {
        setSelectedStoreId(authSession.user.storeId);
      }

      setStatusMessage(`مرحباً ${authSession.user.displayName}`);
    } catch (error: unknown) {
      if (error instanceof ApiError) {
        if (error.status === 401) {
          setStatusMessage("بيانات الدخول غير صحيحة.");
        } else {
          const apiMessage = extractApiMessage(error);
          setStatusMessage(
            apiMessage
              ? `فشل تسجيل الدخول: ${apiMessage}`
              : `فشل تسجيل الدخول (${error.status}).`,
          );
        }
      } else if (isLikelyNetworkError(error)) {
        setStatusMessage(
          `تعذر الاتصال بالسيرفر بعد عدة محاولات. تأكد من تشغيل الباك اند وصحة عنوان API: ${API_BASE_URL}.`,
        );
      } else {
        setStatusMessage("حدث خطأ غير متوقع أثناء تسجيل الدخول.");
      }
    } finally {
      setIsLoggingIn(false);
    }
  }, [passwordInput, usernameInput]);

  useEffect(() => {
    let mounted = true;
    const bootTimeout = setTimeout(() => {
      if (!mounted) {
        return;
      }

      setStatusMessage(
        "تأخر تحميل البيانات المحلية. تم المتابعة مع بيانات افتراضية.",
      );
      setStores(FALLBACK_STORES);
      setSelectedStoreId(FALLBACK_STORES[0]?.id ?? "");
      setIsBootstrapping(false);
    }, 9000);

    void (async () => {
      try {
        const [
          cachedSession,
          cachedStores,
          cachedOrders,
          cachedSettlements,
          cachedExpenses,
          cachedExpenseCategories,
          cachedPurchases,
          cachedInventoryAdjustments,
          cachedInventoryDestructions,
          cachedProducts,
          cachedEmployees,
          cachedEmployeeAbsences,
          cachedEmployeeWithdrawals,
          cachedCashCarryByStore,
          cachedProductOrderByStore,
          cachedPurchaseInvoiceNotes,
          cachedQueue,
          cachedRefreshTimestamps,
        ] = await Promise.all([
          loadObject<AuthSession>(STORAGE_KEYS.authSession),
          loadArray<Store>(STORAGE_KEYS.stores),
          loadArray<LocalOrder>(STORAGE_KEYS.orders),
          loadArray<LocalDailySettlement>(STORAGE_KEYS.dailySettlements),
          loadArray<LocalExpense>(STORAGE_KEYS.expenses),
          loadArray<ExpenseCategoryOption>(STORAGE_KEYS.expenseCategories),
          loadArray<LocalPurchase>(STORAGE_KEYS.purchases),
          loadArray<LocalInventoryAdjustment>(
            STORAGE_KEYS.inventoryAdjustments,
          ),
          loadArray<LocalInventoryDestruction>(
            STORAGE_KEYS.inventoryDestructions,
          ),
          loadArray<ProductTemplate | LocalProduct>(STORAGE_KEYS.products),
          loadArray<Employee>(STORAGE_KEYS.employees),
          loadArray<EmployeeAbsenceEntry>(STORAGE_KEYS.employeeAbsences),
          loadArray<EmployeeWithdrawalEntry>(STORAGE_KEYS.employeeWithdrawals),
          loadObject<Record<string, number>>(STORAGE_KEYS.cashCarryByStore),
          loadObject<Record<string, string[]>>(PRODUCT_ORDER_STORAGE_KEY),
          loadObject<Record<string, string>>(STORAGE_KEYS.purchaseInvoiceNotes),
          loadArray<SyncJob>(STORAGE_KEYS.syncQueue),
          loadObject<RefreshTimestamps>(STORAGE_KEYS.refreshTimestamps),
        ]);

        if (!mounted) {
          return;
        }

        const initialStores =
          cachedStores.length > 0 ? cachedStores : FALLBACK_STORES;
        const correctedPurchases = cachedPurchases
          .map(correctCachedPurchaseDate)
          .filter((item) => item.synced !== true);
        const correctedQueue = cachedQueue.map(correctPurchaseSyncJobDate);
        const missing = await orderReceipts.listMissingKeys().catch(() => new Set<string>());
        const accepted = new Set<string>(missing);
        const identities = new Map<string, OrderIdentity>();
        for (const order of cachedOrders) {
          identities.set(orderKey(order), order);
          if (order.synced === true) accepted.add(orderKey(order));
        }
        for (const job of correctedQueue) {
          const identity = orderJobIdentity(job);
          if (identity) identities.set(orderKey(identity), identity);
        }
        const entries = [...identities.entries()];
        for (let offset = 0; offset < entries.length; offset += 100) {
          await Promise.all(entries.slice(offset, offset + 100).map(async ([key, identity]) => {
            try {
              const evidence = await orderReceipts.get(identity);
              if (evidence) accepted.add(key);
              if (evidence === "missing") {
                missing.add(key);
                // Upgrade older per-order receipts to the discoverable index.
                await orderReceipts.record(identity, "missing");
              }
            } catch {
              // Preserve local data on read failure. The write guard retries the receipt read.
            }
          }));
        }
        if (!mounted) return;
        deletedOrderKeysRef.current = missing;
        setDeletedOrderKeys(missing);
        const recoveredOrders = removeConfirmedOrders(cachedOrders, missing)
          .map((order) => accepted.has(orderKey(order)) && order.synced !== true
            ? { ...order, synced: true } : order);
        if (recoveredOrders.length !== cachedOrders.length ||
            recoveredOrders.some((order, index) => order !== cachedOrders[index])) {
          await saveArray(STORAGE_KEYS.orders, recoveredOrders);
        }
        const recoveredQueue = recoverPendingCreateJobs(
          removeAcknowledgedOrderJobs(correctedQueue, accepted),
          recoveredOrders, cachedSettlements, makeId,
        );
        if (
          correctedPurchases.length !== cachedPurchases.length ||
          correctedPurchases.some(
            (item, index) => item !== cachedPurchases[index],
          )
        ) {
          await saveArray(STORAGE_KEYS.purchases, correctedPurchases);
        }
        if (
          recoveredQueue.length !== cachedQueue.length ||
          recoveredQueue.some((item, index) => item !== cachedQueue[index])
        ) {
          await saveArray(STORAGE_KEYS.syncQueue, recoveredQueue);
        }
        const scopedStores =
          cachedSession?.user.role === "CASHIER" && cachedSession.user.storeId
            ? initialStores.filter(
                (store) => store.id === cachedSession.user.storeId,
              )
            : initialStores;
        const effectiveStores =
          scopedStores.length > 0 ? scopedStores : initialStores;
        const initialStoreId =
          cachedSession?.user.role === "CASHIER" && cachedSession.user.storeId
            ? cachedSession.user.storeId
            : (effectiveStores[0]?.id ?? "");
        const initialProducts =
          cachedProducts.length > 0
            ? cachedProducts.map((item) => toLocalProduct(item))
            : buildProductsFromHistory(correctedPurchases, recoveredOrders).map(
                (item) => toLocalProduct(item),
              );
        const initialExpenseCategories = mergeExpenseCategoryOptions([
          ...DEFAULT_EXPENSE_CATEGORY_OPTIONS,
          ...cachedExpenseCategories,
          ...cachedExpenses.map((item) => ({
            value: normalizeExpenseCategoryValue(item.category),
            label: toExpenseCategoryFallbackLabel(item.category),
          })),
        ]);

        setSession(cachedSession);
        setStores(effectiveStores);
        setOrders(recoveredOrders);
        setReportOrders(recoveredOrders);
        setDailySettlements(cachedSettlements);
        setExpenses(cachedExpenses);
        setExpenseCategoryOptions(initialExpenseCategories);
        setPurchases(correctedPurchases);
        setInventoryAdjustments(cachedInventoryAdjustments);
        setInventoryDestructions(cachedInventoryDestructions);
        setProducts(initialProducts);
        setEmployees(cachedEmployees.map(normalizeLocalEmployeePayrollDay));
        setEmployeeAbsences(cachedEmployeeAbsences);
        setEmployeeWithdrawals(cachedEmployeeWithdrawals);
        hasLoadedCashCarryRef.current = true;
        setCashCarryByStore(cachedCashCarryByStore ?? {});
        setProductOrderByStore(cachedProductOrderByStore ?? {});
        setPurchaseInvoiceNotesByKey(cachedPurchaseInvoiceNotes ?? {});
        setQueue(recoveredQueue);
        refreshTimestampsRef.current = cachedRefreshTimestamps ?? {};
        setSelectedStoreId(initialStoreId);
      } catch {
        if (!mounted) {
          return;
        }

        setSession(null);
        setStores(FALLBACK_STORES);
        setOrders([]);
        setReportOrders([]);
        setDailySettlements([]);
        setExpenses([]);
        setExpenseCategoryOptions(DEFAULT_EXPENSE_CATEGORY_OPTIONS);
        setPurchases([]);
        setInventoryAdjustments([]);
        setInventoryDestructions([]);
        setProducts([]);
        setEmployees([]);
        setEmployeeAbsences([]);
        setEmployeeWithdrawals([]);
        hasLoadedCashCarryRef.current = true;
        setCashCarryByStore({});
        setProductOrderByStore({});
        setPurchaseInvoiceNotesByKey({});
        setQueue([]);
        refreshTimestampsRef.current = {};
        setSelectedStoreId(FALLBACK_STORES[0]?.id ?? "");
        setStatusMessage(
          "حدث خطأ في تحميل البيانات المحلية. تم تشغيل النظام بالوضع الافتراضي.",
        );
      } finally {
        clearTimeout(bootTimeout);
        if (mounted) {
          setIsBootstrapping(false);
        }
      }
    })();

    return () => {
      mounted = false;
      clearTimeout(bootTimeout);
    };
  }, []);

  useEffect(() => {
    void saveObject(STORAGE_KEYS.authSession, session);
  }, [session]);

  useEffect(() => {
    void saveArray(STORAGE_KEYS.expenseCategories, expenseCategoryOptions);
  }, [expenseCategoryOptions]);

  useEffect(() => {
    void saveArray(STORAGE_KEYS.inventoryAdjustments, inventoryAdjustments);
  }, [inventoryAdjustments]);

  useEffect(() => {
    void saveArray(STORAGE_KEYS.inventoryDestructions, inventoryDestructions);
  }, [inventoryDestructions]);

  useEffect(() => {
    void saveArray(STORAGE_KEYS.products, products);
  }, [products]);

  useEffect(() => {
    void saveObject(PRODUCT_ORDER_STORAGE_KEY, productOrderByStore);
  }, [productOrderByStore]);

  useEffect(() => {
    if (isBootstrapping) {
      return;
    }

    void saveObject(STORAGE_KEYS.purchaseInvoiceNotes, purchaseInvoiceNotesByKey);
  }, [isBootstrapping, purchaseInvoiceNotesByKey]);

  useEffect(() => {
    void saveArray(STORAGE_KEYS.employees, employees);
  }, [employees]);

  useEffect(() => {
    void saveArray(STORAGE_KEYS.employeeAbsences, employeeAbsences);
  }, [employeeAbsences]);

  useEffect(() => {
    void saveArray(STORAGE_KEYS.employeeWithdrawals, employeeWithdrawals);
  }, [employeeWithdrawals]);

  useEffect(() => {
    if (isBootstrapping || !hasLoadedCashCarryRef.current) {
      return;
    }
    void saveObject(STORAGE_KEYS.cashCarryByStore, cashCarryByStore);
  }, [cashCarryByStore, isBootstrapping]);

  useEffect(() => {
    if (isBootstrapping) {
      return;
    }

    const canSyncStore = (storeId: string) =>
      !isCashier || !assignedStoreId || storeId === assignedStoreId;

    employees
      .filter((item) => item.synced !== true && canSyncStore(item.storeId))
      .forEach((item) => {
        enqueueJob({
          id: makeId("job"),
          referenceId: item.id,
          retries: 0,
          createdAt: item.updatedAt,
          entity: "EMPLOYEE",
          action: "CREATE",
          payload: {
            clientEmployeeId: item.id,
            storeId: item.storeId,
            name: item.name,
            weeklySalary: item.weeklySalary,
            payrollWeekStartDay: normalizePayrollWeekStartDay(
              item.payrollWeekStartDay,
            ),
            isActive: item.isActive,
            syncedAt: item.updatedAt,
          },
        });
      });

    employeeAbsences
      .filter((item) => item.synced !== true && canSyncStore(item.storeId))
      .forEach((item) => {
        enqueueJob({
          id: makeId("job"),
          referenceId: item.id,
          retries: 0,
          createdAt: item.createdAt,
          entity: "EMPLOYEE_ABSENCE",
          action: "CREATE",
          payload: {
            clientAbsenceId: item.id,
            employeeClientId: item.employeeId,
            storeId: item.storeId,
            absenceDate: item.absenceDate,
            note: item.note,
            syncedAt: item.createdAt,
          },
        });
      });

    employeeWithdrawals
      .filter((item) => item.synced !== true && canSyncStore(item.storeId))
      .forEach((item) => {
        enqueueJob({
          id: makeId("job"),
          referenceId: item.id,
          retries: 0,
          createdAt: item.createdAt,
          entity: "EMPLOYEE_WITHDRAWAL",
          action: "CREATE",
          payload: {
            clientWithdrawalId: item.id,
            employeeClientId: item.employeeId,
            storeId: item.storeId,
            amount: item.amount,
            withdrawalDate: item.withdrawalDate,
            note: item.note,
            syncedAt: item.createdAt,
          },
        });
      });

    if (isAdmin) {
      inventoryAdjustments
        .filter((item) => item.synced !== true)
        .forEach((item) => {
          enqueueJob({
            id: makeId("job"),
            referenceId: `${item.storeId}:${item.productClientId}`,
            retries: 0,
            createdAt: item.adjustedAt,
            entity: "INVENTORY_ADJUSTMENT",
            action: "CREATE",
            payload: {
              clientAdjustmentId: item.clientAdjustmentId,
              storeId: item.storeId,
              productClientId: item.productClientId,
              actualQuantity: item.actualQuantity,
              adjustedAt: item.adjustedAt,
              syncedAt: item.syncedAt,
            },
          });
        });

    }

    inventoryDestructions
      .filter((item) => item.synced !== true && canSyncStore(item.storeId))
      .forEach((item) => {
        enqueueJob({
          id: makeId("job"),
          referenceId: item.clientDestructionId,
          retries: 0,
          createdAt: item.destroyedAt,
          entity: "INVENTORY_DESTRUCTION",
          action: "CREATE",
          payload: {
            clientDestructionId: item.clientDestructionId,
            storeId: item.storeId,
            productClientId: item.productClientId,
            quantity: item.quantity,
            note: item.note,
            destroyedAt: item.destroyedAt,
            syncedAt: item.syncedAt,
          },
        });
      });
  }, [
    assignedStoreId,
    employeeAbsences,
    employeeWithdrawals,
    employees,
    enqueueJob,
    inventoryAdjustments,
    inventoryDestructions,
    isAdmin,
    isBootstrapping,
    isCashier,
  ]);

  useEffect(() => {
    let mounted = true;

    void NetInfo.fetch().then((state) => {
      if (!mounted) {
        return;
      }

      const connected = Boolean(
        state.isConnected && state.isInternetReachable !== false,
      );
      setIsOnline(connected);
    });

    const unsubscribe = NetInfo.addEventListener((state) => {
      const connected = Boolean(
        state.isConnected && state.isInternetReachable !== false,
      );
      setIsOnline(connected);
    });

    return () => {
      mounted = false;
      unsubscribe();
    };
  }, []);

  useEffect(() => {
    const availableKeys = new Set<AppScreenKey>([
      ...navItems.map((item) => item.key),
      ...(isAdmin ? (["admin"] as AppScreenKey[]) : []),
    ]);
    if (!availableKeys.has(activeScreen)) {
      setActiveScreen(navItems[0]?.key ?? "pos");
    }
  }, [activeScreen, isAdmin, navItems]);

  useEffect(() => {
    setIsMobileNavOpen(false);
    setIsMobileNavVisible(false);
  }, [activeScreen]);

  useEffect(() => {
    if (activeScreen !== "pos") {
      flushPendingOrderSyncMarks();
    }
  }, [activeScreen, flushPendingOrderSyncMarks]);

  useEffect(() => {
    if (isDesktop) {
      setIsMobileNavOpen(false);
      setIsMobileNavVisible(false);
    }
  }, [isDesktop]);

  useEffect(() => {
    if (!isMobileNavVisible) {
      mobileNavTranslateX.setValue(mobileNavDrawerWidth + 32);
      mobileNavBackdropOpacity.setValue(0);
    }
  }, [
    isMobileNavVisible,
    mobileNavBackdropOpacity,
    mobileNavDrawerWidth,
    mobileNavTranslateX,
  ]);

  useEffect(() => {
    if (isCashier && assignedStoreId) {
      setSelectedStoreId(assignedStoreId);
    }
  }, [assignedStoreId, isCashier]);

  useEffect(() => {
    setTodaySupplyInputs({});
    setSettlementActualInputs({});
    setSelectedInventoryDestructionProductId("");
    setInventoryDestructionQuantityInput("");
    setInventoryDestructionNoteInput("");
    setInventoryDestructionInputs({});
    setInventoryDestructionNoteInputs({});
    setCashBoxInput("");
    setSharesInput("");
    setActualRemainingInput("");
    setSettlementNoteInput("");
    setEmployeeEditingId(null);
    setEmployeeNameInput("");
    setEmployeeWeeklySalaryInput("");
    setEmployeePayrollWeekStartDayInput(DEFAULT_PAYROLL_WEEK_START_DAY);
    setTawasiCapitalInput("");
    setTawasiSellPriceInput("");
    setTawasiNoteInput("");
    const currentDate = toIsoDateOnlyInTimeZone(new Date());
    setPurchaseInvoiceDateInput(currentDate);
    setActivePurchaseInvoiceDate(currentDate);
    setPurchaseInvoiceNoteInput("");
    setSupplyPaymentAmountInput("");
    setSupplyPaymentNoteInput("");
    setSelectedOrderInvoice(null);
    setSelectedExpenseDetails(null);
    setSelectedSettlementDetail(null);
    setIsTodayPurchasesInvoiceOpen(false);
  }, [selectedStoreId]);

  useEffect(() => {
    if (!selectedStoreId && stores.length > 0) {
      setSelectedStoreId(stores[0].id);
    }
  }, [selectedStoreId, stores]);

  useEffect(() => {
    const validIds = new Set(products.map((item) => item.id));
    setProductOrderByStore((previous) => {
      let changed = false;
      const next: Record<string, string[]> = {};

      Object.entries(previous).forEach(([storeId, orderedIds]) => {
        const filtered = orderedIds.filter((id) => validIds.has(id));
        if (filtered.length !== orderedIds.length) {
          changed = true;
        }
        next[storeId] = filtered;
      });

      return changed ? next : previous;
    });
  }, [products]);

  useEffect(() => {
    const normalizedCurrent =
      normalizeExpenseCategoryValue(expenseCategoryInput);
    const exists = effectiveExpenseCategoryOptions.some(
      (option) =>
        normalizeExpenseCategoryValue(option.value) === normalizedCurrent,
    );
    if (!exists) {
      setExpenseCategoryInput(
        effectiveExpenseCategoryOptions[0]?.value ?? "OTHER",
      );
    }
  }, [effectiveExpenseCategoryOptions, expenseCategoryInput]);

  useEffect(() => {
    if (expenseFilterCategory === "ALL") {
      return;
    }

    const normalizedCurrent = normalizeExpenseCategoryValue(
      expenseFilterCategory,
    );
    const exists = effectiveExpenseCategoryOptions.some(
      (option) =>
        normalizeExpenseCategoryValue(option.value) === normalizedCurrent,
    );
    if (!exists) {
      setExpenseFilterCategory("ALL");
    }
  }, [effectiveExpenseCategoryOptions, expenseFilterCategory]);

  useEffect(() => {
    if (selectedStoreEmployees.length === 0) {
      setAbsenceEmployeeIdInput("");
      setWithdrawalEmployeeIdInput("");
      return;
    }

    if (
      !selectedStoreEmployees.some((item) => item.id === absenceEmployeeIdInput)
    ) {
      setAbsenceEmployeeIdInput(selectedStoreEmployees[0].id);
    }

    if (
      !selectedStoreEmployees.some(
        (item) => item.id === withdrawalEmployeeIdInput,
      )
    ) {
      setWithdrawalEmployeeIdInput(selectedStoreEmployees[0].id);
    }
  }, [
    absenceEmployeeIdInput,
    selectedStoreEmployees,
    withdrawalEmployeeIdInput,
  ]);

  useEffect(() => {
    if (!isOnline || !session?.accessToken) {
      return;
    }

    void refreshActiveScreenDataRef.current();
  }, [
    activeScreen,
    isOnline,
    selectedStoreId,
    session?.accessToken,
  ]);

  useEffect(() => {
    if (!isOnline || !session?.accessToken) {
      return;
    }

    const subscription = AppState.addEventListener("change", (nextState) => {
      const previousState = appStateRef.current;
      appStateRef.current = nextState;

      if (previousState !== "active" && nextState === "active") {
        nextSyncAttemptAtRef.current = 0;
        syncRetryDelayMsRef.current = SYNC_RETRY_BASE_DELAY_MS;
        syncWasAvailableRef.current = Boolean(isOnline && session?.accessToken);
        void syncQueueRef.current();
        void refreshActiveScreenDataRef.current();
      } else if (nextState !== "active") {
        syncWasAvailableRef.current = false;
      }
    });

    return () => subscription.remove();
  }, [isOnline, session?.accessToken]);

  useEffect(() => {
    if (!session || !isOnline) {
      return;
    }

    void validateSession();
  }, [isOnline, session?.accessToken, validateSession]);

  const syncQueueTrigger = useMemo(
    () =>
      queue
        .map((job) =>
          [
            job.id,
            job.retries,
            job.permanentFailure ? "1" : "0",
          ].join(":"),
        )
        .join("|"),
    [queue],
  );

  useEffect(() => {
    syncQueueRef.current = syncQueue;
  }, [syncQueue]);

  useEffect(() => {
    const canSyncNow = Boolean(
      isOnline && session?.accessToken && AppState.currentState === "active",
    );
    if (canSyncNow && !syncWasAvailableRef.current) {
      nextSyncAttemptAtRef.current = 0;
      syncRetryDelayMsRef.current = SYNC_RETRY_BASE_DELAY_MS;
    }
    syncWasAvailableRef.current = canSyncNow;

    void syncQueueRef.current();
  }, [isOnline, session?.accessToken, syncQueueTrigger]);

  useEffect(() => {
    if (
      !isOnline ||
      !session?.accessToken ||
      AppState.currentState !== "active" ||
      !queue.some((job) => !job.permanentFailure)
    ) {
      return;
    }

    const delayMs = Math.max(0, nextSyncAttemptAtRef.current - Date.now());
    const timeoutId = setTimeout(() => {
      setSyncRetryTick((value) => value + 1);
      void syncQueueRef.current();
    }, delayMs);

    return () => {
      clearTimeout(timeoutId);
    };
  }, [isOnline, session?.accessToken, syncQueueTrigger, syncRetryTick]);

  const {
    pushPadToken, backspacePad, clearPad, applyDiscountFromPad, activateMultiply, activateAmountMode, 
    roundPadValue, 
  } = usePosKeypad({
    isOnline, setStatusMessage, setStores, selectedStoreId, setDiscountInput, setPosPadInput, 
    posPadInput, setPendingMultiplier, setPendingAmountValue, setCashCarryByStore, setCashBoxInput, 
    authToken, isCashier, assignedStoreId, logout, 
  });

  const updateCashBoxInput = (value: string) => {
    const normalized = normalizeNumericInputText(value);
    if (normalized && !/^\d*\.?\d*$/.test(normalized)) {
      return;
    }
    setCashBoxInput(normalized);
  };

  const updateSharesInput = (value: string) => {
    const normalized = normalizeNumericInputText(value);
    if (normalized && !/^\d*\.?\d*$/.test(normalized)) {
      return;
    }
    setSharesInput(normalized);
  };

  const {
    addProductToCart, addMiscAmountToCart, addIceCreamAmountToCart, addRentAmountToCart, 
  } = useCartActions({
    setStatusMessage, setCart, posPadInput, setPosPadInput, pendingMultiplier, setPendingMultiplier, 
    pendingAmountValue, setPendingAmountValue, products, 
  });

  const addTawasiSupplyFromPad = async () => {
    if (isBuildingOrderRef.current) {
      return;
    }

    if (!posPadInput.trim()) {
      setStatusMessage("أدخل مبلغ التواصي من لوحة الأرقام أولاً.");
      return;
    }

    const tawasiAmount = parseNumberInput(posPadInput);
    if (tawasiAmount <= 0) {
      setStatusMessage("مبلغ التواصي غير صالح.");
      return;
    }

    if (!session) {
      setStatusMessage("سجّل الدخول أولاً.");
      return;
    }

    const effectiveStoreId = isCashier
      ? assignedStoreId ?? ""
      : selectedStoreId;
    if (!effectiveStoreId) {
      setStatusMessage("اختر المحل أولاً.");
      return;
    }

    isBuildingOrderRef.current = true;
    const orderedAt = new Date().toISOString();
    const clientOrderId = makeId("order");
    const payload: CreateOrderPayload = {
      clientOrderId,
      storeId: effectiveStoreId,
      cashierName: session.user.displayName,
      status: "COMPLETED",
      paymentMethod: "CASH",
      subtotal: tawasiAmount,
      discount: 0,
      tax: 0,
      total: tawasiAmount,
      items: [
        {
          productName: "تواصي",
          quantity: 1,
          unitPrice: tawasiAmount,
          lineTotal: tawasiAmount,
        },
      ],
      orderedAt,
    };

    const localOrder: LocalOrder = {
      ...payload,
      synced: false,
      createdLocallyAt: orderedAt,
    };

    setOrders((previous) => {
      const next = [localOrder, ...previous];
      persistOrders(next);
      return next;
    });

    setPosPadInput("");
    setPendingMultiplier(null);
    setPendingAmountValue(null);
    setIsRefundMode(false);

    const syncJob: SyncJob = {
      id: makeId("job"),
      referenceId: clientOrderId,
      retries: 0,
      createdAt: orderedAt,
      entity: "ORDER",
      action: "CREATE",
      payload,
    };

    enqueueJob(syncJob);
    releaseOrderBuildLock();
    setStatusMessage(
      `تم حفظ بيع التواصي بقيمة ${formatMoney(tawasiAmount)} محلياً وجاري رفعه بالخلفية.`,
    );
    return;

  };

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
