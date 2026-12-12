import { useRef, useState } from "react";
import { AppState } from "react-native";
import { AppScreenKey, AuthSession } from "../types";
import { SYNC_RETRY_BASE_DELAY_MS } from "./syncQueueRetry";
import { RefreshTimestamps, ActiveScreenRefreshOptions } from "./controllerShared";

export function useControllerRuntimeState() {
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

  return {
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
  };
}
