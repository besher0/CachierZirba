import NetInfo from "@react-native-community/netinfo";
import { useCallback, useEffect } from "react";
import { Animated, AppState } from "react-native";
import { API_BASE_URL, DEFAULT_EXPENSE_CATEGORY_OPTIONS, FALLBACK_STORES, STORAGE_KEYS } from "../config";
import { ApiError, login } from "../services/api";
import { AppScreenKey, AuthSession, Employee, EmployeeAbsenceEntry, EmployeeWithdrawalEntry, ExpenseCategory, LocalDailySettlement, LocalExpense, LocalInventoryAdjustment, LocalInventoryDestruction, LocalOrder, LocalProduct, LocalPurchase, LoginPayload, ProductTemplate, Store, SyncJob } from "../types";
import { toIsoDateOnlyInTimeZone } from "../utils/businessDate";
import { recoverPendingCreateJobs } from "./syncQueueRecovery";
import { orderJobIdentity, orderKey, removeAcknowledgedOrderJobs, removeConfirmedOrders, type OrderIdentity } from "./orderDeletionSync";
import { SYNC_RETRY_BASE_DELAY_MS } from "./syncQueueRetry";
import { ExpenseCategoryOption, ExpenseRow, OrderHistoryRow, PRODUCT_ORDER_STORAGE_KEY, SettlementDayDetail, buildProductsFromHistory, extractApiMessage, isLikelyNetworkError, loadArray, loadObject, makeId, mergeExpenseCategoryOptions, normalizeExpenseCategoryValue, normalizePayrollWeekStartDay, saveArray, saveObject, toExpenseCategoryFallbackLabel, toLocalProduct } from "../support/appSupport";
import { DEFAULT_PAYROLL_WEEK_START_DAY, RefreshTimestamps, ActiveScreenRefreshOptions, correctCachedPurchaseDate, correctPurchaseSyncJobDate, normalizeLocalEmployeePayrollDay } from "./controllerShared";
import type { AppStateStatus } from "react-native";
import type { OrderEvidence } from "./orderDeletionSync";
import type { NavItem } from "../support/appSupport";

interface UseSessionLifecycleInput {
  isDesktop: boolean;
  mobileNavDrawerWidth: number;
  setIsBootstrapping: React.Dispatch<React.SetStateAction<boolean>>;
  isBootstrapping: boolean;
  setSession: React.Dispatch<React.SetStateAction<AuthSession | null>>;
  session: AuthSession | null;
  usernameInput: string;
  passwordInput: string;
  setPasswordInput: React.Dispatch<React.SetStateAction<string>>;
  setIsLoggingIn: React.Dispatch<React.SetStateAction<boolean>>;
  setActiveScreen: React.Dispatch<React.SetStateAction<AppScreenKey>>;
  activeScreen: AppScreenKey;
  setIsOnline: React.Dispatch<React.SetStateAction<boolean>>;
  isOnline: boolean;
  syncRetryDelayMsRef: React.RefObject<number>;
  nextSyncAttemptAtRef: React.RefObject<number>;
  syncWasAvailableRef: React.RefObject<boolean>;
  syncQueueRef: React.RefObject<() => Promise<void>>;
  hasLoadedCashCarryRef: React.RefObject<boolean>;
  refreshTimestampsRef: React.RefObject<RefreshTimestamps>;
  refreshActiveScreenDataRef: React.RefObject<(options?: ActiveScreenRefreshOptions) => Promise<void>>;
  appStateRef: React.RefObject<AppStateStatus>;
  setStatusMessage: React.Dispatch<React.SetStateAction<string>>;
  setStores: React.Dispatch<React.SetStateAction<Store[]>>;
  stores: Store[];
  setSelectedStoreId: React.Dispatch<React.SetStateAction<string>>;
  selectedStoreId: string;
  setOrders: React.Dispatch<React.SetStateAction<LocalOrder[]>>;
  setReportOrders: React.Dispatch<React.SetStateAction<LocalOrder[]>>;
  setDailySettlements: React.Dispatch<React.SetStateAction<LocalDailySettlement[]>>;
  setExpenses: React.Dispatch<React.SetStateAction<LocalExpense[]>>;
  setPurchases: React.Dispatch<React.SetStateAction<LocalPurchase[]>>;
  setInventoryAdjustments: React.Dispatch<React.SetStateAction<LocalInventoryAdjustment[]>>;
  inventoryAdjustments: LocalInventoryAdjustment[];
  setInventoryDestructions: React.Dispatch<React.SetStateAction<LocalInventoryDestruction[]>>;
  inventoryDestructions: LocalInventoryDestruction[];
  setQueue: React.Dispatch<React.SetStateAction<SyncJob[]>>;
  setCashCarryByStore: React.Dispatch<React.SetStateAction<Record<string, number>>>;
  cashCarryByStore: Record<string, number>;
  setCashBoxInput: React.Dispatch<React.SetStateAction<string>>;
  setSharesInput: React.Dispatch<React.SetStateAction<string>>;
  setActualRemainingInput: React.Dispatch<React.SetStateAction<string>>;
  setSettlementNoteInput: React.Dispatch<React.SetStateAction<string>>;
  orderReceipts: { get: (order: OrderIdentity) => Promise<OrderEvidence | undefined>; record: (order: OrderIdentity, evidence: OrderEvidence) => Promise<void>; listMissingKeys: () => Promise<Set<string>>; };
  setDeletedOrderKeys: React.Dispatch<React.SetStateAction<ReadonlySet<string>>>;
  deletedOrderKeysRef: React.RefObject<ReadonlySet<string>>;
  setSelectedOrderInvoice: React.Dispatch<React.SetStateAction<OrderHistoryRow | null>>;
  setSelectedSettlementDetail: React.Dispatch<React.SetStateAction<SettlementDayDetail | null>>;
  setSelectedExpenseDetails: React.Dispatch<React.SetStateAction<ExpenseRow | null>>;
  setIsTodayPurchasesInvoiceOpen: React.Dispatch<React.SetStateAction<boolean>>;
  setExpenseCategoryOptions: React.Dispatch<React.SetStateAction<ExpenseCategoryOption[]>>;
  expenseCategoryOptions: ExpenseCategoryOption[];
  expenseCategoryInput: ExpenseCategory;
  setExpenseCategoryInput: React.Dispatch<React.SetStateAction<ExpenseCategory>>;
  expenseFilterCategory: ExpenseCategory | "ALL";
  setExpenseFilterCategory: React.Dispatch<React.SetStateAction<ExpenseCategory | "ALL">>;
  setPurchaseInvoiceDateInput: React.Dispatch<React.SetStateAction<string>>;
  setActivePurchaseInvoiceDate: React.Dispatch<React.SetStateAction<string>>;
  setPurchaseInvoiceNotesByKey: React.Dispatch<React.SetStateAction<Record<string, string>>>;
  purchaseInvoiceNotesByKey: Record<string, string>;
  setPurchaseInvoiceNoteInput: React.Dispatch<React.SetStateAction<string>>;
  setTawasiCapitalInput: React.Dispatch<React.SetStateAction<string>>;
  setTawasiSellPriceInput: React.Dispatch<React.SetStateAction<string>>;
  setTawasiNoteInput: React.Dispatch<React.SetStateAction<string>>;
  setSupplyPaymentAmountInput: React.Dispatch<React.SetStateAction<string>>;
  setSupplyPaymentNoteInput: React.Dispatch<React.SetStateAction<string>>;
  setProducts: React.Dispatch<React.SetStateAction<LocalProduct[]>>;
  products: LocalProduct[];
  setProductOrderByStore: React.Dispatch<React.SetStateAction<Record<string, string[]>>>;
  productOrderByStore: Record<string, string[]>;
  setTodaySupplyInputs: React.Dispatch<React.SetStateAction<Record<string, string>>>;
  setEmployees: React.Dispatch<React.SetStateAction<Employee[]>>;
  employees: Employee[];
  setEmployeeAbsences: React.Dispatch<React.SetStateAction<EmployeeAbsenceEntry[]>>;
  employeeAbsences: EmployeeAbsenceEntry[];
  setEmployeeWithdrawals: React.Dispatch<React.SetStateAction<EmployeeWithdrawalEntry[]>>;
  employeeWithdrawals: EmployeeWithdrawalEntry[];
  setEmployeeNameInput: React.Dispatch<React.SetStateAction<string>>;
  setEmployeeWeeklySalaryInput: React.Dispatch<React.SetStateAction<string>>;
  setEmployeePayrollWeekStartDayInput: React.Dispatch<React.SetStateAction<number>>;
  setEmployeeEditingId: React.Dispatch<React.SetStateAction<string | null>>;
  setAbsenceEmployeeIdInput: React.Dispatch<React.SetStateAction<string>>;
  absenceEmployeeIdInput: string;
  setWithdrawalEmployeeIdInput: React.Dispatch<React.SetStateAction<string>>;
  withdrawalEmployeeIdInput: string;
  setSettlementActualInputs: React.Dispatch<React.SetStateAction<Record<string, string>>>;
  setSelectedInventoryDestructionProductId: React.Dispatch<React.SetStateAction<string>>;
  setInventoryDestructionQuantityInput: React.Dispatch<React.SetStateAction<string>>;
  setInventoryDestructionNoteInput: React.Dispatch<React.SetStateAction<string>>;
  setInventoryDestructionInputs: React.Dispatch<React.SetStateAction<Record<string, string>>>;
  setInventoryDestructionNoteInputs: React.Dispatch<React.SetStateAction<Record<string, string>>>;
  setIsMobileNavOpen: React.Dispatch<React.SetStateAction<boolean>>;
  setIsMobileNavVisible: React.Dispatch<React.SetStateAction<boolean>>;
  isMobileNavVisible: boolean;
  mobileNavTranslateX: Animated.Value;
  mobileNavBackdropOpacity: Animated.Value;
  isAdmin: boolean;
  isCashier: boolean;
  assignedStoreId: string | null;
  navItems: NavItem[];
  selectedStoreEmployees: Employee[];
  effectiveExpenseCategoryOptions: ExpenseCategoryOption[];
  flushPendingOrderSyncMarks: () => void;
  enqueueJob: (job: SyncJob) => void;
  validateSession: () => Promise<void>;
}

export function useSessionLifecycle(input: UseSessionLifecycleInput) {
  const {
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
  } = input;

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

  return {
    loginUser, 
  };
}
