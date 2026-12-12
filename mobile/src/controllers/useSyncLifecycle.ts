import { useEffect, useMemo } from "react";
import { AppState } from "react-native";
import { AuthSession, SyncJob } from "../types";
import { SYNC_RETRY_BASE_DELAY_MS } from "./syncQueueRetry";

interface UseSyncLifecycleInput {
  session: AuthSession | null;
  isOnline: boolean;
  syncRetryDelayMsRef: React.RefObject<number>;
  nextSyncAttemptAtRef: React.RefObject<number>;
  syncWasAvailableRef: React.RefObject<boolean>;
  syncQueueRef: React.RefObject<() => Promise<void>>;
  setSyncRetryTick: React.Dispatch<React.SetStateAction<number>>;
  syncRetryTick: number;
  queue: SyncJob[];
  syncQueue: () => Promise<void>;
}

export function useSyncLifecycle(input: UseSyncLifecycleInput) {
  const {
    session, isOnline, syncRetryDelayMsRef, nextSyncAttemptAtRef, syncWasAvailableRef, syncQueueRef, 
    setSyncRetryTick, syncRetryTick, queue, syncQueue, 
  } = input;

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
}
