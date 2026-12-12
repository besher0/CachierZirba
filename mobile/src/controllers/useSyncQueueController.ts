import { useCallback } from "react";
import { AppState } from "react-native";
import { STORAGE_KEYS } from "../config";
import { ApiError, deleteEmployeeAbsence, deleteEmployeeWithdrawal, deleteExpense, deletePurchase, patchProduct, patchEmployee, patchExpense, patchPurchase, postDailySettlement, postEmployee, postEmployeeAbsence, postEmployeeWithdrawal, postExpense, postInventoryAdjustment, postInventoryDestruction, postProduct, postPurchase, deleteProduct } from "../services/api";
import { ApiDailySettlement, ApiEmployee, ApiEmployeeAbsence, ApiEmployeeWithdrawal, ApiExpense, ApiInventoryAdjustment, ApiInventoryDestruction, ApiOrder, ApiProduct, ApiPurchase, AppScreenKey, CreateDailySettlementPayload, CreateEmployeeAbsencePayload, CreateEmployeePayload, CreateEmployeeWithdrawalPayload, CreateExpensePayload, CreateInventoryAdjustmentPayload, CreateInventoryDestructionPayload, CreateOrderPayload, CreateProductPayload, CreatePurchasePayload, LocalExpense, SyncJob, UpdateProductPayload, UpdateEmployeePayload, UpdateExpensePayload, UpdatePurchasePayload } from "../types";
import { getRunnableSyncJobs, getSyncEntity, isAuditOrder, isExistingSettlementConflict, settlementDependencyKey } from "./syncQueuePolicy";
import { getNextSyncRetryDelayMs, SYNC_RETRY_BASE_DELAY_MS } from "./syncQueueRetry";
import { isLikelyNetworkError, isRemoteUri, saveArray, uploadExpenseImageToCloudinary } from "../support/appSupport";
import { MAX_SYNC_JOB_RETRIES, DailySettlementRefreshOptions, UnsupportedSyncOperationError, isPermanentSyncError } from "./controllerShared";

interface UseSyncQueueControllerInput {
  isOnline: boolean;
  setIsSyncing: React.Dispatch<React.SetStateAction<boolean>>;
  isSyncingRef: React.RefObject<boolean>;
  activeScreenRef: React.RefObject<AppScreenKey>;
  inFlightSyncJobIdsRef: React.RefObject<Set<string>>;
  syncRetryDelayMsRef: React.RefObject<number>;
  nextSyncAttemptAtRef: React.RefObject<number>;
  setStatusMessage: React.Dispatch<React.SetStateAction<string>>;
  expenses: LocalExpense[];
  setExpenses: React.Dispatch<React.SetStateAction<LocalExpense[]>>;
  queue: SyncJob[];
  setQueue: React.Dispatch<React.SetStateAction<SyncJob[]>>;
  authToken: string;
  isAdmin: boolean;
  logout: (message: string) => void;
  persistSyncQueue: (next: SyncJob[]) => void;
  submitOrderWithReceipt: (token: string, payload: CreateOrderPayload) => Promise<ApiOrder | undefined>;
  markSettlementSynced: (referenceId: string) => void;
  removeSettlementAdjustmentOrders: (createdAt: string, storeId: string) => void;
  markExpenseSynced: (referenceId: string) => void;
  markPurchaseSynced: (referenceId: string) => void;
  upsertRemoteOrder: (order: ApiOrder) => void;
  upsertRemotePurchase: (purchase: ApiPurchase) => void;
  upsertRemoteExpense: (expense: ApiExpense) => void;
  upsertRemoteSettlement: (settlement: ApiDailySettlement) => void;
  removeRemotePurchase: (clientPurchaseId: string) => void;
  removeRemoteExpense: (clientExpenseId: string) => void;
  upsertSyncedProduct: (product: ApiProduct) => void;
  removeSyncedProduct: (clientProductId: string) => void;
  markProductSynced: (referenceId: string) => void;
  markInventoryAdjustmentSynced: (clientAdjustmentId: string) => void;
  markInventoryDestructionSynced: (clientDestructionId: string) => void;
  upsertRemoteInventoryAdjustment: (adjustment: ApiInventoryAdjustment) => void;
  upsertRemoteInventoryDestruction: (destruction: ApiInventoryDestruction) => void;
  markEmployeeSynced: (referenceId: string) => void;
  upsertSyncedEmployee: (employee: ApiEmployee) => void;
  markEmployeeAbsenceSynced: (referenceId: string) => void;
  upsertSyncedEmployeeAbsence: (absence: ApiEmployeeAbsence) => void;
  removeSyncedEmployeeAbsence: (clientAbsenceId: string) => void;
  markEmployeeWithdrawalSynced: (referenceId: string) => void;
  upsertSyncedEmployeeWithdrawal: (withdrawal: ApiEmployeeWithdrawal) => void;
  removeSyncedEmployeeWithdrawal: (clientWithdrawalId: string) => void;
  refreshDailySettlementsData: (options?: DailySettlementRefreshOptions) => Promise<boolean>;
  invalidateRefreshResources: (job: SyncJob) => void;
}

export function useSyncQueueController(input: UseSyncQueueControllerInput) {
  const {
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
  } = input;

  const syncQueue = useCallback(async () => {
    if (!isOnline || isSyncingRef.current || queue.length === 0 || !authToken) {
      return;
    }

    if (AppState.currentState !== "active") {
      return;
    }

    if (Date.now() < nextSyncAttemptAtRef.current) {
      return;
    }

    const jobsToSync = getRunnableSyncJobs(queue);
    if (jobsToSync.length === 0) {
      const permanentlyFailedCount = queue.filter(
        (job) => job.permanentFailure,
      ).length;
      if (activeScreenRef.current !== "pos") {
        setStatusMessage(
        `يوجد ${permanentlyFailedCount} عملية متوقفة بسبب خطأ دائم وتحتاج إلى تعديل البيانات قبل إعادة المحاولة.`,
      );
      }
      return;
    }

    isSyncingRef.current = true;
    if (activeScreenRef.current !== "pos") {
      setIsSyncing(true);
    setStatusMessage("يتم حالياً مزامنة العمليات المحلية...");
    }

    const completedJobIds = new Set<string>();
    const retryJobs = new Map<string, SyncJob>();
    const blockedSettlementAdjustmentTimes = new Set<string>();
    const pendingSettlementTimes = new Set(
      queue.filter((job) => getSyncEntity(job) === "DAILY_SETTLEMENT")
        .map(settlementDependencyKey),
    );
    let stoppedForConnection = false;
    let stoppedForAuthentication = false;

    for (let index = 0; index < jobsToSync.length; index += 1) {
      const job = jobsToSync[index];
      const dependencyKey = settlementDependencyKey(job);
      if (isAuditOrder(job)) {
        if (blockedSettlementAdjustmentTimes.has(dependencyKey)) {
          completedJobIds.add(job.id);
          continue;
        }
        // Never send audit orders while their settlement is still unresolved.
        if (pendingSettlementTimes.has(dependencyKey)) continue;
      }

      inFlightSyncJobIdsRef.current.add(job.id);

      try {
        const entity = job.entity ?? job.type;
        const action = job.action ?? "CREATE";
        let handled = true;

        if (entity === "ORDER") {
          const order = await submitOrderWithReceipt(authToken, job.payload as CreateOrderPayload);
          if (order) upsertRemoteOrder(order);
        } else if (entity === "DAILY_SETTLEMENT") {
          const settlementPayload =
            job.payload as Partial<CreateDailySettlementPayload>;
          const expectedRemainingFallback = Math.max(
            (settlementPayload.expectedRevenue ?? 0) -
              (settlementPayload.cashBoxAmount ?? 0) -
              (settlementPayload.sharesAmount ?? 0),
            0,
          );

          const settlement = await postDailySettlement(authToken, {
            ...(settlementPayload as CreateDailySettlementPayload),
            actualRemainingAmount:
              settlementPayload.actualRemainingAmount ??
              Number(expectedRemainingFallback.toFixed(2)),
          });
          upsertRemoteSettlement(settlement);
          markSettlementSynced(job.referenceId);
          pendingSettlementTimes.delete(dependencyKey);
        } else if (entity === "EXPENSE" && action === "CREATE") {
          let payload = job.payload as CreateExpensePayload;
          const matchingExpense = expenses.find(
            (item) => item.clientExpenseId === job.referenceId,
          );
          if (!payload.imageUrl && matchingExpense?.localImageUri) {
            if (isRemoteUri(matchingExpense.localImageUri)) {
              payload = { ...payload, imageUrl: matchingExpense.localImageUri };
            } else {
              const uploadedImageUrl = await uploadExpenseImageToCloudinary(
                authToken,
                matchingExpense.localImageUri,
              );
              payload = { ...payload, imageUrl: uploadedImageUrl };
            }

            setExpenses((previous) => {
              const next = previous.map((item) =>
                item.clientExpenseId === job.referenceId
                  ? { ...item, imageUrl: payload.imageUrl }
                  : item,
              );
              void saveArray(STORAGE_KEYS.expenses, next);
              return next;
            });
          }

          const expense = await postExpense(authToken, payload);
          upsertRemoteExpense(expense);
          markExpenseSynced(job.referenceId);
        } else if (entity === "EXPENSE" && action === "UPDATE") {
          let payload = job.payload as UpdateExpensePayload & {
            storeId?: string;
          };
          const matchingExpense = expenses.find(
            (item) => item.clientExpenseId === job.referenceId,
          );
          if (!payload.imageUrl && matchingExpense?.localImageUri) {
            if (isRemoteUri(matchingExpense.localImageUri)) {
              payload = { ...payload, imageUrl: matchingExpense.localImageUri };
            } else {
              const uploadedImageUrl = await uploadExpenseImageToCloudinary(
                authToken,
                matchingExpense.localImageUri,
              );
              payload = { ...payload, imageUrl: uploadedImageUrl };
            }

            setExpenses((previous) => {
              const next = previous.map((item) =>
                item.clientExpenseId === job.referenceId
                  ? { ...item, imageUrl: payload.imageUrl }
                  : item,
              );
              void saveArray(STORAGE_KEYS.expenses, next);
              return next;
            });
          }

          const { storeId: _expenseStoreId, ...expensePatchPayload } = payload;
          const expense = await patchExpense(
            authToken,
            job.referenceId,
            expensePatchPayload,
          );
          upsertRemoteExpense(expense);
          markExpenseSynced(job.referenceId);
        } else if (entity === "EXPENSE" && action === "DELETE") {
          await deleteExpense(authToken, job.referenceId);
          removeRemoteExpense(job.referenceId);
        } else if (entity === "PURCHASE" && action === "CREATE") {
          const purchase = await postPurchase(
            authToken,
            job.payload as CreatePurchasePayload,
          );
          upsertRemotePurchase(purchase);
          markPurchaseSynced(job.referenceId);
        } else if (entity === "PURCHASE" && action === "UPDATE") {
          const {
            storeId: _purchaseStoreId,
            ...purchasePatchPayload
          } = job.payload as UpdatePurchasePayload & { storeId?: string };
          const purchase = await patchPurchase(
            authToken,
            job.referenceId,
            purchasePatchPayload,
          );
          upsertRemotePurchase(purchase);
          markPurchaseSynced(job.referenceId);
        } else if (entity === "PURCHASE" && action === "DELETE") {
          await deletePurchase(authToken, job.referenceId);
          removeRemotePurchase(job.referenceId);
        } else if (entity === "PRODUCT" && action === "CREATE") {
          const product = await postProduct(
            authToken,
            job.payload as CreateProductPayload,
          );
          upsertSyncedProduct(product);
          markProductSynced(job.referenceId);
        } else if (entity === "PRODUCT" && action === "UPDATE") {
          const {
            storeId: _productStoreId,
            ...productPatchPayload
          } = job.payload as UpdateProductPayload & { storeId?: string };
          const product = await patchProduct(
            authToken,
            job.referenceId,
            productPatchPayload,
          );
          upsertSyncedProduct(product);
          markProductSynced(job.referenceId);
        } else if (entity === "PRODUCT" && action === "DELETE") {
          await deleteProduct(authToken, job.referenceId);
          removeSyncedProduct(job.referenceId);
        } else if (
          entity === "INVENTORY_ADJUSTMENT" &&
          action === "CREATE"
        ) {
          if (!isAdmin) {
            retryJobs.set(job.id, job);
            continue;
          }
          const adjustmentPayload =
            job.payload as CreateInventoryAdjustmentPayload;
          const adjustment = await postInventoryAdjustment(
            authToken,
            adjustmentPayload,
          );
          upsertRemoteInventoryAdjustment(adjustment);
          markInventoryAdjustmentSynced(
            adjustmentPayload.clientAdjustmentId,
          );
        } else if (
          entity === "INVENTORY_DESTRUCTION" &&
          action === "CREATE"
        ) {
          const destructionPayload =
            job.payload as CreateInventoryDestructionPayload;
          const destruction = await postInventoryDestruction(
            authToken,
            destructionPayload,
          );
          upsertRemoteInventoryDestruction(destruction);
          markInventoryDestructionSynced(
            destructionPayload.clientDestructionId,
          );
        } else if (entity === "EMPLOYEE" && action === "CREATE") {
          const employee = await postEmployee(
            authToken,
            job.payload as CreateEmployeePayload,
          );
          upsertSyncedEmployee(employee);
          markEmployeeSynced(job.referenceId);
        } else if (entity === "EMPLOYEE" && action === "UPDATE") {
          const {
            storeId: _employeeStoreId,
            ...employeePatchPayload
          } = job.payload as UpdateEmployeePayload & { storeId?: string };
          const employee = await patchEmployee(
            authToken,
            job.referenceId,
            employeePatchPayload,
          );
          upsertSyncedEmployee(employee);
          markEmployeeSynced(job.referenceId);
        } else if (entity === "EMPLOYEE_ABSENCE" && action === "CREATE") {
          const absence = await postEmployeeAbsence(
            authToken,
            job.payload as CreateEmployeeAbsencePayload,
          );
          upsertSyncedEmployeeAbsence(absence);
          markEmployeeAbsenceSynced(job.referenceId);
        } else if (entity === "EMPLOYEE_ABSENCE" && action === "DELETE") {
          await deleteEmployeeAbsence(authToken, job.referenceId);
          removeSyncedEmployeeAbsence(job.referenceId);
        } else if (entity === "EMPLOYEE_WITHDRAWAL" && action === "CREATE") {
          const withdrawal = await postEmployeeWithdrawal(
            authToken,
            job.payload as CreateEmployeeWithdrawalPayload,
          );
          upsertSyncedEmployeeWithdrawal(withdrawal);
          markEmployeeWithdrawalSynced(job.referenceId);
        } else if (entity === "EMPLOYEE_WITHDRAWAL" && action === "DELETE") {
          await deleteEmployeeWithdrawal(authToken, job.referenceId);
          removeSyncedEmployeeWithdrawal(job.referenceId);
        } else {
          handled = false;
        }

        if (!handled) {
          throw new UnsupportedSyncOperationError(
            `Unsupported sync operation: ${entity ?? "UNKNOWN"}/${action}`,
          );
        }

        invalidateRefreshResources(job);
        completedJobIds.add(job.id);
      } catch (error: unknown) {
        if (error instanceof ApiError && error.status === 401) {
          stoppedForAuthentication = true;
          logout("انتهت الجلسة أثناء المزامنة. الرجاء تسجيل الدخول مجدداً.");
          break;
        }

        if (isLikelyNetworkError(error)) {
          stoppedForConnection = true;
          break;
        }

        const entity = job.entity ?? job.type;
        const action = job.action ?? "CREATE";
        if (
          entity === "DAILY_SETTLEMENT" &&
          error instanceof ApiError &&
          isExistingSettlementConflict(error.status, error.bodyText)
        ) {
          completedJobIds.add(job.id);
          blockedSettlementAdjustmentTimes.add(dependencyKey);
          pendingSettlementTimes.delete(dependencyKey);
          markSettlementSynced(job.referenceId);
          removeSettlementAdjustmentOrders(job.createdAt, (job.payload as CreateDailySettlementPayload).storeId);
          invalidateRefreshResources(job);
          void refreshDailySettlementsData({
            limit: 1,
            offset: 0,
            merge: true,
          });
          continue;
        }

        if (
          error instanceof ApiError &&
          error.status === 404 &&
          action === "DELETE"
        ) {
          if (entity === "EXPENSE") {
            removeRemoteExpense(job.referenceId);
          } else if (entity === "PURCHASE") {
            removeRemotePurchase(job.referenceId);
          } else if (entity === "PRODUCT") {
            removeSyncedProduct(job.referenceId);
          } else if (entity === "EMPLOYEE_ABSENCE") {
            removeSyncedEmployeeAbsence(job.referenceId);
          } else if (entity === "EMPLOYEE_WITHDRAWAL") {
            removeSyncedEmployeeWithdrawal(job.referenceId);
          }
          invalidateRefreshResources(job);
          completedJobIds.add(job.id);
          continue;
        }

        const permanentFailure = isPermanentSyncError(error);
        retryJobs.set(job.id, {
          ...job,
          retries: permanentFailure
            ? MAX_SYNC_JOB_RETRIES
            : Math.min(job.retries + 1, MAX_SYNC_JOB_RETRIES - 1),
          permanentFailure: permanentFailure || undefined,
        });
      } finally {
        inFlightSyncJobIdsRef.current.delete(job.id);
      }
    }

    setQueue((currentQueue) => {
      const next = currentQueue.flatMap((currentJob) => {
        if (completedJobIds.has(currentJob.id)) {
          return [];
        }

        const retryJob = retryJobs.get(currentJob.id);
        return retryJob ? [retryJob] : [currentJob];
      });
      persistSyncQueue(next);
      return next;
    });
    isSyncingRef.current = false;
    setIsSyncing((current) => (current ? false : current));

    const snapshotRemainingCount =
      jobsToSync.length - completedJobIds.size;
    if (snapshotRemainingCount === 0) {
      syncRetryDelayMsRef.current = SYNC_RETRY_BASE_DELAY_MS;
      nextSyncAttemptAtRef.current = 0;
      if (activeScreenRef.current !== "pos") {
      setStatusMessage(
        `تمت مزامنة ${completedJobIds.size} عملية مؤجلة بنجاح.`,
      );
      }
      return;
    }

    if (stoppedForAuthentication) {
      nextSyncAttemptAtRef.current = Number.POSITIVE_INFINITY;
      return;
    }

    if (snapshotRemainingCount > 0) {
      const retryDelay = syncRetryDelayMsRef.current;
      nextSyncAttemptAtRef.current = Date.now() + retryDelay;
      syncRetryDelayMsRef.current = getNextSyncRetryDelayMs(retryDelay);
    }

    if (activeScreenRef.current !== "pos") {
    setStatusMessage(
      stoppedForConnection
        ? `توقف الاتصال بعد مزامنة ${completedJobIds.size} عملية، وستُستكمل البقية تلقائياً.`
        : `تمت مزامنة ${completedJobIds.size} عملية، وبقي ${snapshotRemainingCount} عملية معلقة.`,
    );
    }
  }, [
    isAdmin,
    isOnline,
    expenses,
    invalidateRefreshResources,
    markExpenseSynced,
    markEmployeeAbsenceSynced,
    markEmployeeSynced,
    markEmployeeWithdrawalSynced,
    markInventoryAdjustmentSynced,
    markInventoryDestructionSynced,
    upsertRemoteInventoryAdjustment,
    upsertRemoteInventoryDestruction,
    submitOrderWithReceipt,
    markProductSynced,
    markPurchaseSynced,
    markSettlementSynced,
    persistSyncQueue,
    queue,
    removeRemoteExpense,
    removeRemotePurchase,
    removeSettlementAdjustmentOrders,
    removeSyncedEmployeeAbsence,
    removeSyncedEmployeeWithdrawal,
    removeSyncedProduct,
    authToken,
    logout,
    refreshDailySettlementsData,
    upsertRemoteExpense,
    upsertRemoteOrder,
    upsertRemotePurchase,
    upsertRemoteSettlement,
    upsertSyncedEmployee,
    upsertSyncedEmployeeAbsence,
    upsertSyncedEmployeeWithdrawal,
    upsertSyncedProduct,
  ]);

  return {
    syncQueue, 
  };
}
