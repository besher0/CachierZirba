import { useCallback, useEffect } from "react";
import { AppState } from "react-native";
import { STORAGE_KEYS } from "../config";
import { AppScreenKey, AuthSession, SyncJob } from "../types";
import { getSyncInvalidationPlan } from "./syncQueueInvalidation";
import { saveObject } from "../support/appSupport";
import { RESOURCE_REFRESH_TTL_MS, RefreshTimestamps, ActiveScreenRefreshOptions } from "./controllerShared";

interface UseRefreshCoordinatorInput {
  isBootstrapping: boolean;
  session: AuthSession | null;
  activeScreen: AppScreenKey;
  isOnline: boolean;
  setIsRefreshingActiveScreen: React.Dispatch<React.SetStateAction<boolean>>;
  refreshTimestampsRef: React.RefObject<RefreshTimestamps>;
  resourceRefreshPromisesRef: React.RefObject<Map<string, Promise<boolean>>>;
  activeScreenRefreshPromiseRef: React.RefObject<{ key: string; promise: Promise<void>; } | null>;
  refreshActiveScreenDataRef: React.RefObject<(options?: ActiveScreenRefreshOptions) => Promise<void>>;
  selectedStoreId: string;
  adminFromDateInput: string;
  adminToDateInput: string;
  adminProductSalesFromInput: string;
  adminProductSalesToInput: string;
  authToken: string;
  isAdmin: boolean;
  reconcileKnownOrderCache: (token: string, storeId: string) => Promise<boolean>;
  refreshStoresData: () => Promise<boolean>;
  refreshOrdersData: () => Promise<boolean>;
  refreshExpensesData: () => Promise<boolean>;
  refreshInventoryData: () => Promise<boolean>;
  refreshEmployeesData: () => Promise<boolean>;
  refreshProductsData: () => Promise<boolean>;
  refreshSettlementData: () => Promise<boolean>;
  refreshDashboardData: () => Promise<boolean | undefined>;
  refreshAdminProductSalesData: () => Promise<boolean>;
}

export function useRefreshCoordinator(input: UseRefreshCoordinatorInput) {
  const {
    isBootstrapping, session, activeScreen, isOnline, setIsRefreshingActiveScreen, 
    refreshTimestampsRef, resourceRefreshPromisesRef, activeScreenRefreshPromiseRef, 
    refreshActiveScreenDataRef, selectedStoreId, adminFromDateInput, adminToDateInput, 
    adminProductSalesFromInput, adminProductSalesToInput, authToken, isAdmin, reconcileKnownOrderCache, 
    refreshStoresData, refreshOrdersData, refreshExpensesData, refreshInventoryData, 
    refreshEmployeesData, refreshProductsData, refreshSettlementData, refreshDashboardData, 
    refreshAdminProductSalesData, 
  } = input;

  const markResourceFresh = useCallback((resourceKey: string) => {
    const next = {
      ...refreshTimestampsRef.current,
      [resourceKey]: Date.now(),
    };
    refreshTimestampsRef.current = next;
    void saveObject(STORAGE_KEYS.refreshTimestamps, next);
  }, []);

  const invalidateRefreshResources = useCallback(
    (job: SyncJob) => {
      const plan = getSyncInvalidationPlan(job, selectedStoreId);
      if (plan.keys.length === 0 && plan.prefixes.length === 0) {
        return;
      }

      const previous = refreshTimestampsRef.current;
      let changed = false;
      const next = { ...previous };

      plan.keys.forEach((key) => {
        if (key in next) {
          delete next[key];
          changed = true;
        }
      });

      plan.prefixes.forEach((prefix) => {
        Object.keys(next).forEach((key) => {
          if (key.startsWith(prefix)) {
            delete next[key];
            changed = true;
          }
        });
      });

      if (changed) {
        refreshTimestampsRef.current = next;
        void saveObject(STORAGE_KEYS.refreshTimestamps, next);
      }

      if (__DEV__) {
        const entity = job.entity ?? job.type ?? "UNKNOWN";
        const action = job.action ?? "CREATE";
        console.info("[sync]", entity, action, "invalidated", {
          keys: plan.keys,
          prefixes: plan.prefixes,
        });
      }
    },
    [selectedStoreId],
  );

  const refreshResource = useCallback(
    async (
      resourceKey: string,
      refresh: () => Promise<boolean | undefined>,
      force: boolean,
    ) => {
      const refreshedAt = refreshTimestampsRef.current[resourceKey] ?? 0;
      if (!force && Date.now() - refreshedAt < RESOURCE_REFRESH_TTL_MS) {
        return true;
      }

      const inFlight = resourceRefreshPromisesRef.current.get(resourceKey);
      if (inFlight) {
        return inFlight;
      }

      const refreshPromise = refresh()
        .then((succeeded) => {
          if (succeeded) {
            markResourceFresh(resourceKey);
          }
          return Boolean(succeeded);
        })
        .finally(() => {
          if (
            resourceRefreshPromisesRef.current.get(resourceKey) ===
            refreshPromise
          ) {
            resourceRefreshPromisesRef.current.delete(resourceKey);
          }
        });

      resourceRefreshPromisesRef.current.set(resourceKey, refreshPromise);
      return refreshPromise;
    },
    [markResourceFresh],
  );

  const refreshActiveScreenData = useCallback(async (
    options: ActiveScreenRefreshOptions = {},
  ) => {
    if (!isOnline || !session?.accessToken) {
      return;
    }

    const force = options.force ?? false;
    const showIndicator = options.showIndicator ?? force;
    const refreshKey = `${activeScreen}:${selectedStoreId}:${session.accessToken}`;
    if (activeScreenRefreshPromiseRef.current?.key === refreshKey) {
      await activeScreenRefreshPromiseRef.current.promise;
      return;
    }

    const refreshPromise = (async () => {
      if (showIndicator) {
        setIsRefreshingActiveScreen(true);
      }

      const refreshForStore = (
        resource: string,
        refresh: () => Promise<boolean | undefined>,
      ) => refreshResource(`${resource}:${selectedStoreId}`, refresh, force);
      const refreshGlobal = (
        resource: string,
        refresh: () => Promise<boolean | undefined>,
      ) => refreshResource(`${resource}:global`, refresh, force);

      try {
        switch (activeScreen) {
          case "pos":
            await Promise.all([
              refreshGlobal("stores", refreshStoresData),
              refreshGlobal("products", refreshProductsData),
            ]);
            return;
          case "purchases":
            await Promise.all([
              refreshGlobal("products", refreshProductsData),
              refreshForStore("inventory", refreshInventoryData),
              refreshForStore("orders", refreshOrdersData),
            ]);
            return;
          case "expenses":
            await refreshForStore("expenses", refreshExpensesData);
            return;
          case "employees":
            await refreshForStore("employees", refreshEmployeesData);
            return;
          case "orders":
            await refreshForStore("orders", refreshOrdersData);
            return;
          case "settlement":
            await Promise.all([
              refreshForStore("settlement", refreshSettlementData),
              isAdmin
                ? refreshResource(
                    `product-sales:${selectedStoreId}:${adminProductSalesFromInput}:${adminProductSalesToInput}`,
                    refreshAdminProductSalesData,
                    force,
                  )
                : Promise.resolve(false),
            ]);
            return;
          case "admin":
            await Promise.all([
              refreshGlobal("stores", refreshStoresData),
              refreshResource(
                `dashboard:${adminFromDateInput}:${adminToDateInput}`,
                refreshDashboardData,
                force,
              ),
            ]);
            return;
        }
      } finally {
        if (showIndicator) {
          setIsRefreshingActiveScreen(false);
        }
      }
    })();

    activeScreenRefreshPromiseRef.current = {
      key: refreshKey,
      promise: refreshPromise,
    };

    try {
      await refreshPromise;
    } finally {
      if (activeScreenRefreshPromiseRef.current?.promise === refreshPromise) {
        activeScreenRefreshPromiseRef.current = null;
      }
    }
  }, [
    activeScreen,
    adminFromDateInput,
    adminProductSalesFromInput,
    adminProductSalesToInput,
    adminToDateInput,
    isAdmin,
    isOnline,
    refreshAdminProductSalesData,
    refreshDashboardData,
    refreshEmployeesData,
    refreshExpensesData,
    refreshInventoryData,
    refreshOrdersData,
    refreshProductsData,
    refreshSettlementData,
    refreshResource,
    refreshStoresData,
    selectedStoreId,
    session?.accessToken,
  ]);

  useEffect(() => {
    refreshActiveScreenDataRef.current = refreshActiveScreenData;
  }, [refreshActiveScreenData]);

  useEffect(() => {
    if (isBootstrapping || !authToken || !selectedStoreId || !isOnline) return;
    let cancelled = false;
    const check = async () => {
      if (AppState.currentState !== "active" || cancelled) return;
      const changed = await reconcileKnownOrderCache(authToken, selectedStoreId);
      // The admin dashboard may aggregate branches never cached on this device.
      // Refresh its live sales reports even if no local deletion was detected.
      if (!cancelled && (changed || activeScreen === "admin" || activeScreen === "orders")) {
        void refreshActiveScreenDataRef.current({ force: true, showIndicator: false });
      }
    };
    void check();
    const interval = setInterval(() => { void check(); }, 60000);
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") void check();
    });
    return () => {
      cancelled = true;
      clearInterval(interval);
      subscription.remove();
    };
  }, [activeScreen, authToken, isBootstrapping, isOnline, selectedStoreId, reconcileKnownOrderCache]);

  return {
    invalidateRefreshResources, refreshActiveScreenData, 
  };
}
