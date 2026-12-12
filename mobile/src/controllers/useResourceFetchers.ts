import { useCallback } from "react";
import { STORAGE_KEYS } from "../config";
import { ApiError, fetchCashboxWithdrawals, fetchDashboard, fetchDailySettlements, fetchEmployeeAbsences, fetchEmployees, fetchEmployeeWithdrawals, fetchExpenses, fetchInventoryAdjustments, fetchInventoryDestructions, fetchInventoryStock, fetchOrders, fetchProducts, fetchPurchases, fetchStoreProductSales, fetchStores } from "../services/api";
import { ApiCashboxWithdrawal, ApiDailySettlement, ApiExpense, ApiInventoryAdjustment, ApiInventoryDestruction, ApiInventoryStockRow, ApiOrder, ApiProductSalesSummaryRow, ApiPurchase, CreateDailySettlementPayload, DashboardStoreSummary, Employee, EmployeeAbsenceEntry, EmployeeWithdrawalEntry, LocalDailySettlement, LocalExpense, LocalOrder, LocalProduct, Store, SyncJob } from "../types";
import { removeConfirmedOrders } from "./orderDeletionSync";
import { getEarliestIsoTimestamp, mergeProductsWithRemote, normalizeIsoTimestamp, normalizePayrollWeekStartDay, saveArray, toLocalProduct } from "../support/appSupport";
import { ORDER_REFRESH_LIMIT, LIST_REFRESH_LIMIT, SETTLEMENT_CYCLE_PAGE_LIMIT, DailySettlementRefreshOptions, fetchAllListPages, toBusinessDateFromTimestamp, normalizeLocalEmployeePayrollDay } from "./controllerShared";

interface UseResourceFetchersInput {
  isOnline: boolean;
  settlementRefreshPromiseRef: React.RefObject<{ key: string; promise: Promise<boolean>; } | null>;
  latestRemoteSettlementCycleRef: React.RefObject<{ closedAt: string | null; clientClosureId: string | null; businessDate: string | null; }>;
  setStatusMessage: React.Dispatch<React.SetStateAction<string>>;
  setStores: React.Dispatch<React.SetStateAction<Store[]>>;
  setSelectedStoreId: React.Dispatch<React.SetStateAction<string>>;
  selectedStoreId: string;
  setOrders: React.Dispatch<React.SetStateAction<LocalOrder[]>>;
  dailySettlements: LocalDailySettlement[];
  setDailySettlements: React.Dispatch<React.SetStateAction<LocalDailySettlement[]>>;
  setExpenses: React.Dispatch<React.SetStateAction<LocalExpense[]>>;
  setQueue: React.Dispatch<React.SetStateAction<SyncJob[]>>;
  queue: SyncJob[];
  setCashCarryByStore: React.Dispatch<React.SetStateAction<Record<string, number>>>;
  setDashboardTotals: React.Dispatch<React.SetStateAction<{ ordersCount: number; completedRevenue: number; refundAmount: number; sharesAmount: number; cashBoxAmount: number; cashBoxWithdrawalsAmount: number; actualCashBoxRemainingAmount: number; expectedCarryForwardAmount: number; actualRemainingAmount: number; settlementDifferenceAmount: number; netProfit: number; } | null>>;
  setDashboardSummaries: React.Dispatch<React.SetStateAction<DashboardStoreSummary[]>>;
  setAdminCashboxWithdrawals: React.Dispatch<React.SetStateAction<ApiCashboxWithdrawal[]>>;
  setAdminProductSalesRows: React.Dispatch<React.SetStateAction<ApiProductSalesSummaryRow[]>>;
  setRemoteOrders: React.Dispatch<React.SetStateAction<ApiOrder[]>>;
  deletedOrderKeysRef: React.RefObject<ReadonlySet<string>>;
  orderSnapshotRef: React.RefObject<{ orders: LocalOrder[]; remoteOrders: ApiOrder[]; token: string; storeId: string; online: boolean; ready: boolean; }>;
  setRemoteSettlements: React.Dispatch<React.SetStateAction<ApiDailySettlement[]>>;
  setRemoteExpenses: React.Dispatch<React.SetStateAction<ApiExpense[]>>;
  setRemoteInventoryAdjustments: React.Dispatch<React.SetStateAction<ApiInventoryAdjustment[]>>;
  setRemoteInventoryDestructions: React.Dispatch<React.SetStateAction<ApiInventoryDestruction[]>>;
  setRemoteInventoryStockRows: React.Dispatch<React.SetStateAction<ApiInventoryStockRow[]>>;
  setProducts: React.Dispatch<React.SetStateAction<LocalProduct[]>>;
  setEmployees: React.Dispatch<React.SetStateAction<Employee[]>>;
  setEmployeeAbsences: React.Dispatch<React.SetStateAction<EmployeeAbsenceEntry[]>>;
  setEmployeeWithdrawals: React.Dispatch<React.SetStateAction<EmployeeWithdrawalEntry[]>>;
  adminFromDateInput: string;
  adminToDateInput: string;
  adminProductSalesFromInput: string;
  adminProductSalesToInput: string;
  authToken: string;
  isAdmin: boolean;
  isCashier: boolean;
  assignedStoreId: string | null;
  todayDate: string;
  settlementCycleStartIso: string | null;
  settlementCycleStartClosureId: string | null;
  handleApiFailure: (error: unknown, fallbackMessage: string) => void;
  persistOrders: (next: LocalOrder[]) => void;
  persistSyncQueue: (next: SyncJob[]) => void;
  reconcileKnownOrderCache: (token: string, storeId: string) => Promise<boolean>;
  replaceRemotePurchases: (data: ApiPurchase[]) => void;
}

export function useResourceFetchers(input: UseResourceFetchersInput) {
  const {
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
  } = input;

  const refreshStoresData = useCallback(async () => {
    if (!authToken) {
      return false;
    }

    try {
      const remoteStores = await fetchStores(authToken);
      if (remoteStores.length === 0) {
        return false;
      }

      setStores(remoteStores);
      await saveArray(STORAGE_KEYS.stores, remoteStores);
      setCashCarryByStore((previous) => ({
        ...previous,
        ...Object.fromEntries(
          remoteStores.map((store) => [
            store.id,
            Number((store.cashCarryAmount ?? 0).toFixed(2)),
          ]),
        ),
      }));

      setSelectedStoreId((previous) => {
        if (isCashier && assignedStoreId) {
          return assignedStoreId;
        }

        return previous || remoteStores[0]?.id || previous;
      });
      return true;
    } catch (error: unknown) {
      handleApiFailure(error, "تعذر تحميل المحلات من السيرفر.");
      return false;
    }
  }, [assignedStoreId, authToken, handleApiFailure, isCashier]);

  const refreshOrdersData = useCallback(async () => {
    if (!authToken || !selectedStoreId || !isOnline) {
      return false;
    }

    try {
      const data = await fetchOrders(authToken, {
        storeId: selectedStoreId,
        limit: ORDER_REFRESH_LIMIT,
      });
      await reconcileKnownOrderCache(authToken, selectedStoreId);
      const current = orderSnapshotRef.current;
      if (current.token !== authToken || current.storeId !== selectedStoreId) return false;
      setRemoteOrders(removeConfirmedOrders(data, deletedOrderKeysRef.current));
      return true;
    } catch (error: unknown) {
      handleApiFailure(error, "تعذر تحديث سجل الطلبات من السيرفر.");
      return false;
    }
  }, [authToken, handleApiFailure, isOnline, selectedStoreId, reconcileKnownOrderCache]);

  const refreshSettlementOrdersData = useCallback(async () => {
    if (!authToken || !selectedStoreId || !isOnline) {
      return false;
    }

    try {
      const data = await fetchOrders(authToken, {
        storeId: selectedStoreId,
        limit: ORDER_REFRESH_LIMIT,
      });
      setRemoteOrders(removeConfirmedOrders(data, deletedOrderKeysRef.current));
      return true;
    } catch (error: unknown) {
      handleApiFailure(error, "طھط¹ط°ط± طھط­ط¯ظٹط« ط·ظ„ط¨ط§طھ ط§ظ„طھط³ظˆظٹط© ظ…ظ† ط§ظ„ط³ظٹط±ظپط±.");
      return false;
    }
  }, [
    authToken,
    handleApiFailure,
    isOnline,
    selectedStoreId,
  ]);

  const refreshDailySettlementsData = useCallback(async (
    options: DailySettlementRefreshOptions = {},
  ) => {
    if (!authToken || !selectedStoreId || !isOnline) {
      return false;
    }

    try {
      const data = await fetchDailySettlements(authToken, {
        storeId: selectedStoreId,
        limit: options.limit ?? LIST_REFRESH_LIMIT,
        offset: options.offset ?? 0,
      });
      const latestRemoteSettlement = [...data].sort((a, b) => {
        const dateComparison = b.businessDate.localeCompare(a.businessDate);
        return dateComparison || b.syncedAt.localeCompare(a.syncedAt);
      })[0];
      latestRemoteSettlementCycleRef.current = latestRemoteSettlement
        ? {
            closedAt: normalizeIsoTimestamp(latestRemoteSettlement.syncedAt),
            clientClosureId: latestRemoteSettlement.clientClosureId,
            businessDate: latestRemoteSettlement.businessDate,
          }
        : {
            closedAt: null,
            clientClosureId: null,
            businessDate: null,
          };
      const remoteSettlementDates = new Set(
        data.map((item) => item.businessDate),
      );
      const remoteSettlementClientIds = new Set(
        data.map((item) => item.clientClosureId),
      );
      const staleLocalSettlementTimes = new Set(
        dailySettlements
          .filter(
            (item) =>
              item.storeId === selectedStoreId &&
              (item.synced === true ||
                remoteSettlementDates.has(item.businessDate)),
          )
          .map((item) => item.createdLocallyAt || item.syncedAt),
      );

      if (options.merge) {
        setRemoteSettlements((previous) => {
          const rows = new Map(
            previous.map((item) => [
              `${item.storeId}:${item.clientClosureId}`,
              item,
            ]),
          );
          data.forEach((item) =>
            rows.set(`${item.storeId}:${item.clientClosureId}`, item),
          );
          return Array.from(rows.values());
        });
      } else {
        setRemoteSettlements(data);
      }
      setDailySettlements((previous) => {
        const next = previous.filter(
          (item) =>
            item.storeId !== selectedStoreId ||
            (item.synced !== true &&
              !remoteSettlementDates.has(item.businessDate)),
        );

        if (next.length !== previous.length) {
          void saveArray(STORAGE_KEYS.dailySettlements, next);
        }

        return next;
      });
      if (staleLocalSettlementTimes.size > 0) {
        setOrders((previous) => {
          const next = previous.filter(
            (order) =>
              !(
                staleLocalSettlementTimes.has(order.createdLocallyAt) &&
                order.clientOrderId.startsWith("audit_")
              ),
          );

          if (next.length !== previous.length) {
            persistOrders(next);
          }

          return next;
        });
      }
      setQueue((previous) => {
        const next = previous.filter((job) => {
          const entity = job.entity ?? job.type;
          if (
            entity === "ORDER" &&
            staleLocalSettlementTimes.has(job.createdAt) &&
            job.referenceId.startsWith("audit_")
          ) {
            return false;
          }

          if (entity !== "DAILY_SETTLEMENT") {
            return true;
          }

          const payload =
            job.payload as Partial<CreateDailySettlementPayload>;
          if (remoteSettlementClientIds.has(job.referenceId)) {
            return false;
          }

          return !(
            payload.storeId === selectedStoreId &&
            payload.businessDate !== undefined &&
            remoteSettlementDates.has(payload.businessDate)
          );
        });

        if (next.length !== previous.length) {
          persistSyncQueue(next);
        }

        return next;
      });
      return true;
    } catch (error: unknown) {
      handleApiFailure(error, "تعذر تحديث تسويات اليوم من السيرفر.");
      return false;
    }
  }, [
    authToken,
    dailySettlements,
    handleApiFailure,
    isOnline,
    persistOrders,
    persistSyncQueue,
    selectedStoreId,
  ]);

  const refreshExpensesData = useCallback(async () => {
    if (!authToken || !selectedStoreId || !isOnline) {
      return false;
    }

    try {
      const data = await fetchExpenses(authToken, {
        storeId: selectedStoreId,
        limit: LIST_REFRESH_LIMIT,
        offset: 0,
      });
      setRemoteExpenses(data);
      const remoteIds = new Set(data.map((item) => item.clientExpenseId));
      setExpenses((previous) => {
        const next = previous.filter(
          (item) =>
            item.storeId !== selectedStoreId ||
            item.synced !== true ||
            !remoteIds.has(item.clientExpenseId),
        );
        if (next.length !== previous.length) {
          void saveArray(STORAGE_KEYS.expenses, next);
        }
        return next;
      });
      return true;
    } catch (error: unknown) {
      handleApiFailure(error, "تعذر تحديث المصاريف من السيرفر.");
      return false;
    }
  }, [authToken, handleApiFailure, isOnline, selectedStoreId]);

  const refreshPurchasesData = useCallback(async () => {
    if (!authToken || !selectedStoreId || !isOnline) {
      return false;
    }

    try {
      const data = await fetchPurchases(authToken, {
        storeId: selectedStoreId,
        limit: LIST_REFRESH_LIMIT,
        offset: 0,
      });
      replaceRemotePurchases(data);
      return true;
    } catch (error: unknown) {
      handleApiFailure(error, "تعذر تحديث المشتريات من السيرفر.");
      return false;
    }
  }, [
    authToken,
    handleApiFailure,
    isOnline,
    replaceRemotePurchases,
    selectedStoreId,
  ]);

  const refreshInventoryData = useCallback(async () => {
    if (!authToken || !selectedStoreId || !isOnline) {
      return false;
    }

    try {
      const [purchaseData, stockData, adjustmentData, destructionData] =
        await Promise.all([
        fetchPurchases(authToken, {
          storeId: selectedStoreId,
          limit: LIST_REFRESH_LIMIT,
          offset: 0,
        }),
        fetchInventoryStock(authToken, { storeId: selectedStoreId }),
        fetchInventoryAdjustments(authToken, { storeId: selectedStoreId }),
        fetchInventoryDestructions(authToken, { storeId: selectedStoreId }),
      ]);
      replaceRemotePurchases(purchaseData);
      setRemoteInventoryStockRows(stockData);
      setRemoteInventoryAdjustments(adjustmentData);
      setRemoteInventoryDestructions(destructionData);
      return true;
    } catch (error: unknown) {
      handleApiFailure(error, "تعذر تحديث بيانات المخزون من السيرفر.");
      return false;
    }
  }, [
    authToken,
    handleApiFailure,
    isOnline,
    replaceRemotePurchases,
    selectedStoreId,
  ]);

  const refreshEmployeesData = useCallback(async () => {
    if (!authToken || !selectedStoreId || !isOnline) {
      return false;
    }

    try {
      const [remoteEmployees, remoteAbsences, remoteWithdrawals] =
        await Promise.all([
          fetchEmployees(authToken, { storeId: selectedStoreId }),
          fetchEmployeeAbsences(authToken, { storeId: selectedStoreId }),
          fetchEmployeeWithdrawals(authToken, { storeId: selectedStoreId }),
        ]);
      const pendingAbsenceDeletes = new Set(
        queue
          .filter(
            (job) =>
              job.entity === "EMPLOYEE_ABSENCE" && job.action === "DELETE",
          )
          .map((job) => job.referenceId),
      );
      const pendingWithdrawalDeletes = new Set(
        queue
          .filter(
            (job) =>
              job.entity === "EMPLOYEE_WITHDRAWAL" &&
              job.action === "DELETE",
          )
          .map((job) => job.referenceId),
      );

      setEmployees((previous) => {
        const selected = new Map<string, Employee>();
        remoteEmployees.forEach((item) => {
          selected.set(item.clientEmployeeId, {
            id: item.clientEmployeeId,
            storeId: item.storeId,
            name: item.name,
            weeklySalary: item.weeklySalary,
            payrollWeekStartDay: normalizePayrollWeekStartDay(
              item.payrollWeekStartDay,
            ),
            isActive: item.isActive,
            createdAt: item.createdAt,
            updatedAt: item.updatedAt,
            synced: true,
          });
        });
        previous
          .filter(
            (item) => item.storeId === selectedStoreId && item.synced !== true,
          )
          .forEach((item) =>
            selected.set(item.id, normalizeLocalEmployeePayrollDay(item)),
          );

        return [
          ...previous.filter((item) => item.storeId !== selectedStoreId),
          ...Array.from(selected.values()),
        ].sort((a, b) => a.name.localeCompare(b.name, "ar"));
      });

      setEmployeeAbsences((previous) => {
        const selected = new Map<string, EmployeeAbsenceEntry>();
        remoteAbsences.forEach((item) => {
          if (!pendingAbsenceDeletes.has(item.clientAbsenceId)) {
            selected.set(item.clientAbsenceId, {
              id: item.clientAbsenceId,
              employeeId: item.employeeClientId,
              storeId: item.storeId,
              absenceDate: item.absenceDate,
              note: item.note,
              createdAt: item.createdAt,
              synced: true,
            });
          }
        });
        previous
          .filter(
            (item) => item.storeId === selectedStoreId && item.synced !== true,
          )
          .forEach((item) => selected.set(item.id, item));

        return [
          ...previous.filter((item) => item.storeId !== selectedStoreId),
          ...Array.from(selected.values()),
        ].sort((a, b) => b.absenceDate.localeCompare(a.absenceDate));
      });

      setEmployeeWithdrawals((previous) => {
        const selected = new Map<string, EmployeeWithdrawalEntry>();
        remoteWithdrawals.forEach((item) => {
          if (!pendingWithdrawalDeletes.has(item.clientWithdrawalId)) {
            selected.set(item.clientWithdrawalId, {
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
            });
          }
        });
        previous
          .filter(
            (item) => item.storeId === selectedStoreId && item.synced !== true,
          )
          .forEach((item) => selected.set(item.id, item));

        return [
          ...previous.filter((item) => item.storeId !== selectedStoreId),
          ...Array.from(selected.values()),
        ].sort((a, b) => b.withdrawalDate.localeCompare(a.withdrawalDate));
      });
      return true;
    } catch (error: unknown) {
      handleApiFailure(error, "تعذر تحديث بيانات الموظفين من السيرفر.");
      return false;
    }
  }, [authToken, handleApiFailure, isOnline, queue, selectedStoreId]);

  const refreshProductsData = useCallback(async () => {
    if (!authToken || !isOnline) {
      return false;
    }

    try {
      const data = await fetchProducts(authToken);
      const pendingDeleteIds = new Set(
        queue
          .filter(
            (job) =>
              (job.entity ?? job.type) === "PRODUCT" &&
              (job.action ?? "CREATE") === "DELETE",
          )
          .map((job) => job.referenceId),
      );

      setProducts((previous) => {
        const localProducts = previous.map((item) => toLocalProduct(item));
        const remoteVisibleProducts = data.filter(
          (item) => !pendingDeleteIds.has(item.clientProductId),
        );
        const next = mergeProductsWithRemote(
          remoteVisibleProducts,
          localProducts,
        );
        void saveArray(STORAGE_KEYS.products, next);
        return next;
      });
      return true;
    } catch (error: unknown) {
      handleApiFailure(error, "تعذر تحديث كتالوج المنتجات من السيرفر.");
      return false;
    }
  }, [authToken, handleApiFailure, isOnline, queue]);

  const refreshSettlementData = useCallback(async () => {
    if (!authToken || !selectedStoreId || !isOnline) {
      return false;
    }

    const refreshKey = `${authToken}:${selectedStoreId}`;
    if (settlementRefreshPromiseRef.current?.key === refreshKey) {
      return settlementRefreshPromiseRef.current.promise;
    }

    const refreshPromise = (async () => {
      const settlementsOk = await refreshDailySettlementsData({
        limit: 1,
        offset: 0,
        merge: true,
      });
      const remoteCycleStart = latestRemoteSettlementCycleRef.current.closedAt;
      const localCycleStart = settlementCycleStartIso ?? null;
      const useLocalCycleStart =
        localCycleStart !== null &&
        (remoteCycleStart === null || localCycleStart > remoteCycleStart);
      const cycleStart = useLocalCycleStart
        ? localCycleStart
        : remoteCycleStart ?? undefined;
      const cycleStartDate = cycleStart
        ? toBusinessDateFromTimestamp(cycleStart)
        : undefined;
      const cycleStartClosureId =
        (useLocalCycleStart
          ? settlementCycleStartClosureId
          : latestRemoteSettlementCycleRef.current.clientClosureId) ??
        settlementCycleStartClosureId ??
        undefined;
      const todayIso = new Date().toISOString();

      try {
        const [
          orderData,
          purchaseData,
          expenseData,
          stockData,
          destructionData,
          employeeData,
          withdrawalData,
          productsOk,
        ] = await Promise.all([
          fetchAllListPages((offset) =>
            fetchOrders(authToken, {
              storeId: selectedStoreId,
              from: cycleStart,
              to: todayIso,
              limit: SETTLEMENT_CYCLE_PAGE_LIMIT,
              offset,
            }),
          ),
          fetchAllListPages((offset) =>
            fetchPurchases(authToken, {
              storeId: selectedStoreId,
              from: cycleStartDate,
              to: todayDate,
              limit: SETTLEMENT_CYCLE_PAGE_LIMIT,
              offset,
            }),
          ),
          fetchAllListPages((offset) =>
            fetchExpenses(authToken, {
              storeId: selectedStoreId,
              ...(cycleStartClosureId
                ? { cycleStartClosureId }
                : { unanchoredCycle: true }),
              to: todayDate,
              limit: SETTLEMENT_CYCLE_PAGE_LIMIT,
              offset,
            }),
          ),
          fetchInventoryStock(authToken, {
            storeId: selectedStoreId,
            cycleStartedAt: cycleStart,
          }),
          fetchAllListPages((offset) =>
            fetchInventoryDestructions(authToken, {
              storeId: selectedStoreId,
              from: cycleStart,
              to: todayIso,
              limit: SETTLEMENT_CYCLE_PAGE_LIMIT,
              offset,
            }),
          ),
          fetchEmployees(authToken, { storeId: selectedStoreId }),
          fetchAllListPages((offset) =>
            fetchEmployeeWithdrawals(authToken, {
              storeId: selectedStoreId,
              from: cycleStart,
              to: todayIso,
              limit: SETTLEMENT_CYCLE_PAGE_LIMIT,
              offset,
            }),
          ),
          refreshProductsData(),
        ]);

        setRemoteOrders(removeConfirmedOrders(orderData, deletedOrderKeysRef.current));
        replaceRemotePurchases(purchaseData);
        setRemoteExpenses(expenseData);
        setRemoteInventoryStockRows(stockData);
        setRemoteInventoryDestructions(destructionData);

        const pendingWithdrawalDeletes = new Set(
          queue
            .filter(
              (job) =>
                job.entity === "EMPLOYEE_WITHDRAWAL" &&
                job.action === "DELETE",
            )
            .map((job) => job.referenceId),
        );

        setEmployees((previous) => {
          const selected = new Map<string, Employee>();
          employeeData.forEach((item) => {
            selected.set(item.clientEmployeeId, {
              id: item.clientEmployeeId,
              storeId: item.storeId,
              name: item.name,
              weeklySalary: item.weeklySalary,
              payrollWeekStartDay: normalizePayrollWeekStartDay(
                item.payrollWeekStartDay,
              ),
              isActive: item.isActive,
              createdAt: item.createdAt,
              updatedAt: item.updatedAt,
              synced: true,
            });
          });
          previous
            .filter(
              (item) => item.storeId === selectedStoreId && item.synced !== true,
            )
            .forEach((item) =>
              selected.set(item.id, normalizeLocalEmployeePayrollDay(item)),
            );

          return [
            ...previous.filter((item) => item.storeId !== selectedStoreId),
            ...Array.from(selected.values()),
          ].sort((a, b) => a.name.localeCompare(b.name, "ar"));
        });

        setEmployeeWithdrawals((previous) => {
          const selected = new Map<string, EmployeeWithdrawalEntry>();
          withdrawalData.forEach((item) => {
            if (!pendingWithdrawalDeletes.has(item.clientWithdrawalId)) {
              selected.set(item.clientWithdrawalId, {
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
              });
            }
          });
          previous
            .filter(
              (item) => item.storeId === selectedStoreId && item.synced !== true,
            )
            .forEach((item) => selected.set(item.id, item));

          return [
            ...previous.filter((item) => item.storeId !== selectedStoreId),
            ...Array.from(selected.values()),
          ].sort((a, b) => b.withdrawalDate.localeCompare(a.withdrawalDate));
        });

        return settlementsOk && productsOk;
      } catch (error: unknown) {
        handleApiFailure(error, "تعذر تحديث بيانات التسوية من السيرفر.");
        return false;
      }
    })();
    settlementRefreshPromiseRef.current = {
      key: refreshKey,
      promise: refreshPromise,
    };

    try {
      return await refreshPromise;
    } finally {
      if (settlementRefreshPromiseRef.current?.promise === refreshPromise) {
        settlementRefreshPromiseRef.current = null;
      }
    }
  }, [
    authToken,
    handleApiFailure,
    isOnline,
    queue,
    refreshDailySettlementsData,
    refreshProductsData,
    replaceRemotePurchases,
    selectedStoreId,
    settlementCycleStartClosureId,
    settlementCycleStartIso,
    todayDate,
  ]);

  const refreshDashboardData = useCallback(async () => {
    if (!isOnline || !isAdmin || !authToken) {
      return false;
    }

    if (
      adminFromDateInput &&
      adminToDateInput &&
      adminFromDateInput > adminToDateInput
    ) {
      setStatusMessage("تاريخ البداية يجب أن يكون قبل أو يساوي تاريخ النهاية.");
      return;
    }

    const dateQuery = {
      from: adminFromDateInput || undefined,
      to: adminToDateInput || undefined,
    };

    try {
      const dashboard = await fetchDashboard(authToken, dateQuery);
      setDashboardTotals(dashboard.totals);
      setDashboardSummaries(dashboard.stores);

      try {
        const withdrawals = [] as Awaited<ReturnType<typeof fetchCashboxWithdrawals>>;
        setAdminCashboxWithdrawals(withdrawals);
      } catch (error: unknown) {
        if (error instanceof ApiError && error.status === 404) {
          setStatusMessage(
            "سجل سحوبات الصندوق غير متاح من نسخة السيرفر الحالية. حدّث الباكند وأعد تشغيله.",
          );
        }
        // Keep the last visible rows if the optional withdrawal history fails.
      }

      return true;
    } catch (error: unknown) {
      handleApiFailure(error, "تعذر تحديث لوحة الإدارة حالياً.");
      return false;
    }
  }, [
    adminFromDateInput,
    adminToDateInput,
    authToken,
    handleApiFailure,
    isAdmin,
    isOnline,
  ]);

  const refreshAdminCashboxWithdrawalsData = useCallback(async () => {
    if (!isOnline || !isAdmin || !authToken) {
      return false;
    }

    if (
      adminFromDateInput &&
      adminToDateInput &&
      adminFromDateInput > adminToDateInput
    ) {
      setStatusMessage("تاريخ البداية يجب أن يكون قبل أو يساوي تاريخ النهاية.");
      return false;
    }

    const dateQuery = {
      from: adminFromDateInput || undefined,
      to: adminToDateInput || undefined,
    };

    try {
      const withdrawals = await fetchCashboxWithdrawals(authToken, dateQuery);
      setAdminCashboxWithdrawals(withdrawals);
      return true;
    } catch (error: unknown) {
      if (error instanceof ApiError && error.status === 404) {
        setStatusMessage(
          "سجل سحوبات الصندوق غير متاح من نسخة السيرفر الحالية. حدّث الباكند وأعد تشغيله.",
        );
        return false;
      }

      handleApiFailure(error, "تعذر تحديث سجل سحوبات الصندوق حالياً.");
      return false;
    }
  }, [
    adminFromDateInput,
    adminToDateInput,
    authToken,
    handleApiFailure,
    isAdmin,
    isOnline,
  ]);

  const refreshAdminProductSalesData = useCallback(async () => {
    if (!isOnline || !isAdmin || !authToken || !selectedStoreId) {
      setAdminProductSalesRows([]);
      return false;
    }

    if (
      adminProductSalesFromInput &&
      adminProductSalesToInput &&
      adminProductSalesFromInput > adminProductSalesToInput
    ) {
      setStatusMessage("تاريخ بداية جرد المنتج يجب أن يكون قبل أو يساوي تاريخ النهاية.");
      return false;
    }

    try {
      const rows = await fetchStoreProductSales(authToken, selectedStoreId, {
        from: adminProductSalesFromInput || undefined,
        to: adminProductSalesToInput || undefined,
      });
      setAdminProductSalesRows(rows);
      setStatusMessage("تم تحديث جرد مبيعات المنتج.");
      return true;
    } catch (error: unknown) {
      handleApiFailure(error, "تعذر تحديث جرد مبيعات المنتج حالياً.");
      return false;
    }
  }, [
    adminProductSalesFromInput,
    adminProductSalesToInput,
    authToken,
    handleApiFailure,
    isAdmin,
    isOnline,
    selectedStoreId,
  ]);

  return {
    refreshStoresData, refreshOrdersData, refreshDailySettlementsData, refreshExpensesData, 
    refreshPurchasesData, refreshInventoryData, refreshEmployeesData, refreshProductsData, 
    refreshSettlementData, refreshDashboardData, refreshAdminCashboxWithdrawalsData, 
    refreshAdminProductSalesData, 
  };
}
