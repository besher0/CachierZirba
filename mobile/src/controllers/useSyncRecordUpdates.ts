import { useCallback } from "react";
import { STORAGE_KEYS } from "../config";
import { ApiDailySettlement, ApiEmployee, ApiEmployeeAbsence, ApiEmployeeWithdrawal, ApiExpense, ApiInventoryAdjustment, ApiInventoryDestruction, ApiOrder, ApiProduct, ApiPurchase, Employee, EmployeeAbsenceEntry, EmployeeWithdrawalEntry, LocalDailySettlement, LocalExpense, LocalInventoryAdjustment, LocalInventoryDestruction, LocalOrder, LocalProduct, LocalPurchase, SyncJob } from "../types";
import { orderKey, removeConfirmedOrders } from "./orderDeletionSync";
import { settlementDependencyKey } from "./syncQueuePolicy";
import { getEarliestIsoTimestamp, mapApiProductToLocal, mergeSyncJobs, normalizePayrollWeekStartDay, saveArray } from "../support/appSupport";

interface UseSyncRecordUpdatesInput {
  inFlightSyncJobIdsRef: React.RefObject<Set<string>>;
  setOrders: React.Dispatch<React.SetStateAction<LocalOrder[]>>;
  setDailySettlements: React.Dispatch<React.SetStateAction<LocalDailySettlement[]>>;
  setExpenses: React.Dispatch<React.SetStateAction<LocalExpense[]>>;
  setPurchases: React.Dispatch<React.SetStateAction<LocalPurchase[]>>;
  setInventoryAdjustments: React.Dispatch<React.SetStateAction<LocalInventoryAdjustment[]>>;
  setInventoryDestructions: React.Dispatch<React.SetStateAction<LocalInventoryDestruction[]>>;
  setQueue: React.Dispatch<React.SetStateAction<SyncJob[]>>;
  setRemoteOrders: React.Dispatch<React.SetStateAction<ApiOrder[]>>;
  deletedOrderKeysRef: React.RefObject<ReadonlySet<string>>;
  setRemoteSettlements: React.Dispatch<React.SetStateAction<ApiDailySettlement[]>>;
  setRemoteExpenses: React.Dispatch<React.SetStateAction<ApiExpense[]>>;
  setRemotePurchases: React.Dispatch<React.SetStateAction<ApiPurchase[]>>;
  setRemoteInventoryAdjustments: React.Dispatch<React.SetStateAction<ApiInventoryAdjustment[]>>;
  setRemoteInventoryDestructions: React.Dispatch<React.SetStateAction<ApiInventoryDestruction[]>>;
  setProducts: React.Dispatch<React.SetStateAction<LocalProduct[]>>;
  setEmployees: React.Dispatch<React.SetStateAction<Employee[]>>;
  setEmployeeAbsences: React.Dispatch<React.SetStateAction<EmployeeAbsenceEntry[]>>;
  setEmployeeWithdrawals: React.Dispatch<React.SetStateAction<EmployeeWithdrawalEntry[]>>;
  persistOrders: (next: LocalOrder[]) => void;
  persistSyncQueue: (next: SyncJob[]) => void;
  persistArrayDeferred: (key: string, value: unknown[]) => void;
}

export function useSyncRecordUpdates(input: UseSyncRecordUpdatesInput) {
  const {
    inFlightSyncJobIdsRef, setOrders, setDailySettlements, setExpenses, setPurchases, 
    setInventoryAdjustments, setInventoryDestructions, setQueue, setRemoteOrders, deletedOrderKeysRef, 
    setRemoteSettlements, setRemoteExpenses, setRemotePurchases, setRemoteInventoryAdjustments, 
    setRemoteInventoryDestructions, setProducts, setEmployees, setEmployeeAbsences, 
    setEmployeeWithdrawals, persistOrders, persistSyncQueue, persistArrayDeferred, 
  } = input;

  const markSettlementSynced = useCallback((referenceId: string) => {
    setDailySettlements((previous) => {
      const next = previous.filter(
        (item) => item.clientClosureId !== referenceId,
      );
      if (next.length !== previous.length) {
        void saveArray(STORAGE_KEYS.dailySettlements, next);
      }
      return next;
    });
  }, []);

  const removeSettlementAdjustmentOrders = useCallback(
    (createdAt: string, storeId: string) => {
      setOrders((previous) => {
        const next = previous.filter(
          (order) =>
            !(
              order.createdLocallyAt === createdAt &&
              order.storeId === storeId &&
              order.clientOrderId.startsWith("audit_")
            ),
        );

        if (next.length !== previous.length) {
          persistOrders(next);
        }

        return next;
      });
      setQueue((previous) => {
        const next = previous.filter((job) => {
          const entity = job.entity ?? job.type;
          return !(
            entity === "ORDER" &&
            settlementDependencyKey(job) === JSON.stringify([storeId, createdAt]) &&
            job.referenceId.startsWith("audit_")
          );
        });

        if (next.length !== previous.length) {
          persistSyncQueue(next);
        }

        return next;
      });
    },
    [persistOrders, persistSyncQueue],
  );

  const markExpenseSynced = useCallback((referenceId: string) => {
    setExpenses((previous) => {
      const next = previous.map((item) =>
        item.clientExpenseId === referenceId ? { ...item, synced: true } : item,
      );
      void saveArray(STORAGE_KEYS.expenses, next);
      return next;
    });
  }, []);

  const markPurchaseSynced = useCallback((referenceId: string) => {
    setPurchases((previous) => {
      const next = previous.filter(
        (item) => item.clientPurchaseId !== referenceId,
      );
      persistArrayDeferred(STORAGE_KEYS.purchases, next);
      return next;
    });
  }, [persistArrayDeferred]);

  const replaceRemotePurchases = useCallback((data: ApiPurchase[]) => {
    const remoteIds = new Set(data.map((item) => item.clientPurchaseId));
    setRemotePurchases(data);
    setPurchases((previous) => {
      const next = previous.filter(
        (item) => item.synced !== true && !remoteIds.has(item.clientPurchaseId),
      );
      if (next.length !== previous.length) {
        persistArrayDeferred(STORAGE_KEYS.purchases, next);
      }
      return next;
    });
  }, [persistArrayDeferred]);

  const upsertRemoteOrder = useCallback((order: ApiOrder) => {
    if (deletedOrderKeysRef.current.has(orderKey(order))) return;
    setRemoteOrders((previous) => {
      const rows = new Map(previous.map((item) => [item.clientOrderId, item]));
      rows.set(order.clientOrderId, order);
      return removeConfirmedOrders(Array.from(rows.values()), deletedOrderKeysRef.current).sort((a, b) =>
        b.orderedAt.localeCompare(a.orderedAt),
      );
    });
  }, []);

  const upsertRemotePurchase = useCallback((purchase: ApiPurchase) => {
    setRemotePurchases((previous) => {
      const rows = new Map(
        previous.map((item) => [item.clientPurchaseId, item]),
      );
      rows.set(purchase.clientPurchaseId, purchase);
      return Array.from(rows.values()).sort((a, b) => {
        const dateCompare = b.purchaseDate.localeCompare(a.purchaseDate);
        return dateCompare !== 0
          ? dateCompare
          : b.createdAt.localeCompare(a.createdAt);
      });
    });
  }, []);

  const upsertRemoteExpense = useCallback((expense: ApiExpense) => {
    setRemoteExpenses((previous) => {
      const rows = new Map(previous.map((item) => [item.clientExpenseId, item]));
      rows.set(expense.clientExpenseId, expense);
      return Array.from(rows.values()).sort((a, b) =>
        b.expenseDate.localeCompare(a.expenseDate),
      );
    });
  }, []);

  const upsertRemoteSettlement = useCallback(
    (settlement: ApiDailySettlement) => {
      setRemoteSettlements((previous) => {
        const rows = new Map(
          previous.map((item) => [
            `${item.storeId}:${item.businessDate}`,
            item,
          ]),
        );
        rows.set(
          `${settlement.storeId}:${settlement.businessDate}`,
          settlement,
        );
        return Array.from(rows.values()).sort((a, b) =>
          b.businessDate.localeCompare(a.businessDate),
        );
      });
    },
    [],
  );

  const removeRemotePurchase = useCallback((clientPurchaseId: string) => {
    setRemotePurchases((previous) =>
      previous.filter(
        (item) => item.clientPurchaseId !== clientPurchaseId,
      ),
    );
  }, []);

  const removeRemoteExpense = useCallback((clientExpenseId: string) => {
    setRemoteExpenses((previous) =>
      previous.filter((item) => item.clientExpenseId !== clientExpenseId),
    );
  }, []);

  const upsertSyncedProduct = useCallback((product: ApiProduct) => {
    setProducts((previous) => {
      const localProduct = mapApiProductToLocal(product);
      const rows = new Map(previous.map((item) => [item.clientProductId, item]));
      rows.set(product.clientProductId, localProduct);
      const next = Array.from(rows.values()).sort((a, b) =>
        a.name.localeCompare(b.name, "ar"),
      );
      void saveArray(STORAGE_KEYS.products, next);
      return next;
    });
  }, []);

  const removeSyncedProduct = useCallback((clientProductId: string) => {
    setProducts((previous) => {
      const next = previous.filter(
        (item) => item.clientProductId !== clientProductId,
      );
      if (next.length !== previous.length) {
        void saveArray(STORAGE_KEYS.products, next);
      }
      return next;
    });
  }, []);

  const markProductSynced = useCallback((referenceId: string) => {
    setProducts((previous) => {
      const next = previous.map((item) =>
        item.clientProductId === referenceId
          ? {
              ...item,
              synced: true,
            }
          : item,
      );
      void saveArray(STORAGE_KEYS.products, next);
      return next;
    });
  }, []);

  const markInventoryAdjustmentSynced = useCallback(
    (clientAdjustmentId: string) => {
      setInventoryAdjustments((previous) => {
        const next = previous.filter(
          (item) => item.clientAdjustmentId !== clientAdjustmentId,
        );
        void saveArray(STORAGE_KEYS.inventoryAdjustments, next);
        return next;
      });
    },
    [],
  );

  const markInventoryDestructionSynced = useCallback(
    (clientDestructionId: string) => {
      setInventoryDestructions((previous) => {
        const next = previous.filter(
          (item) => item.clientDestructionId !== clientDestructionId,
        );
        void saveArray(STORAGE_KEYS.inventoryDestructions, next);
        return next;
      });
    },
    [],
  );

  const upsertRemoteInventoryAdjustment = useCallback(
    (adjustment: ApiInventoryAdjustment) => {
      setRemoteInventoryAdjustments((previous) => {
        const rows = new Map(
          previous.map((item) => [item.clientAdjustmentId, item]),
        );
        rows.set(adjustment.clientAdjustmentId, adjustment);
        return Array.from(rows.values()).sort((a, b) =>
          b.adjustedAt.localeCompare(a.adjustedAt),
        );
      });
    },
    [],
  );

  const upsertRemoteInventoryDestruction = useCallback(
    (destruction: ApiInventoryDestruction) => {
      setRemoteInventoryDestructions((previous) => {
        const rows = new Map(
          previous.map((item) => [item.clientDestructionId, item]),
        );
        rows.set(destruction.clientDestructionId, destruction);
        return Array.from(rows.values()).sort((a, b) =>
          b.destroyedAt.localeCompare(a.destroyedAt),
        );
      });
    },
    [],
  );

  const markEmployeeSynced = useCallback((referenceId: string) => {
    setEmployees((previous) => {
      const next = previous.map((item) =>
        item.id === referenceId ? { ...item, synced: true } : item,
      );
      void saveArray(STORAGE_KEYS.employees, next);
      return next;
    });
  }, []);

  const upsertSyncedEmployee = useCallback((employee: ApiEmployee) => {
    setEmployees((previous) => {
      const nextEmployee: Employee = {
        id: employee.clientEmployeeId,
        storeId: employee.storeId,
        name: employee.name,
        weeklySalary: employee.weeklySalary,
        payrollWeekStartDay: normalizePayrollWeekStartDay(
          employee.payrollWeekStartDay,
        ),
        isActive: employee.isActive,
        createdAt: employee.createdAt,
        updatedAt: employee.updatedAt,
        synced: true,
      };
      const rows = new Map(previous.map((item) => [item.id, item]));
      rows.set(nextEmployee.id, nextEmployee);
      const next = Array.from(rows.values()).sort((a, b) =>
        a.name.localeCompare(b.name, "ar"),
      );
      void saveArray(STORAGE_KEYS.employees, next);
      return next;
    });
  }, []);

  const markEmployeeAbsenceSynced = useCallback((referenceId: string) => {
    setEmployeeAbsences((previous) => {
      const next = previous.map((item) =>
        item.id === referenceId ? { ...item, synced: true } : item,
      );
      void saveArray(STORAGE_KEYS.employeeAbsences, next);
      return next;
    });
  }, []);

  const upsertSyncedEmployeeAbsence = useCallback(
    (absence: ApiEmployeeAbsence) => {
      setEmployeeAbsences((previous) => {
        const nextAbsence: EmployeeAbsenceEntry = {
          id: absence.clientAbsenceId,
          employeeId: absence.employeeClientId,
          storeId: absence.storeId,
          absenceDate: absence.absenceDate,
          note: absence.note,
          createdAt: absence.createdAt,
          synced: true,
        };
        const rows = new Map(previous.map((item) => [item.id, item]));
        rows.set(nextAbsence.id, nextAbsence);
        const next = Array.from(rows.values()).sort((a, b) =>
          b.absenceDate.localeCompare(a.absenceDate),
        );
        void saveArray(STORAGE_KEYS.employeeAbsences, next);
        return next;
      });
    },
    [],
  );

  const removeSyncedEmployeeAbsence = useCallback((clientAbsenceId: string) => {
    setEmployeeAbsences((previous) => {
      const next = previous.filter((item) => item.id !== clientAbsenceId);
      if (next.length !== previous.length) {
        void saveArray(STORAGE_KEYS.employeeAbsences, next);
      }
      return next;
    });
  }, []);

  const markEmployeeWithdrawalSynced = useCallback((referenceId: string) => {
    setEmployeeWithdrawals((previous) => {
      const next = previous.map((item) =>
        item.id === referenceId ? { ...item, synced: true } : item,
      );
      void saveArray(STORAGE_KEYS.employeeWithdrawals, next);
      return next;
    });
  }, []);

  const upsertSyncedEmployeeWithdrawal = useCallback(
    (withdrawal: ApiEmployeeWithdrawal) => {
      setEmployeeWithdrawals((previous) => {
        const nextWithdrawal: EmployeeWithdrawalEntry = {
          id: withdrawal.clientWithdrawalId,
          employeeId: withdrawal.employeeClientId,
          storeId: withdrawal.storeId,
          amount: withdrawal.amount,
          withdrawalDate: withdrawal.withdrawalDate,
          note: withdrawal.note,
          createdAt:
            getEarliestIsoTimestamp(withdrawal.syncedAt, withdrawal.createdAt) ??
            withdrawal.createdAt,
          synced: true,
        };
        const rows = new Map(previous.map((item) => [item.id, item]));
        rows.set(nextWithdrawal.id, nextWithdrawal);
        const next = Array.from(rows.values()).sort((a, b) =>
          b.withdrawalDate.localeCompare(a.withdrawalDate),
        );
        void saveArray(STORAGE_KEYS.employeeWithdrawals, next);
        return next;
      });
    },
    [],
  );

  const removeSyncedEmployeeWithdrawal = useCallback(
    (clientWithdrawalId: string) => {
      setEmployeeWithdrawals((previous) => {
        const next = previous.filter((item) => item.id !== clientWithdrawalId);
        if (next.length !== previous.length) {
          void saveArray(STORAGE_KEYS.employeeWithdrawals, next);
        }
        return next;
      });
    },
    [],
  );

  const enqueueJob = useCallback((job: SyncJob) => {
    setQueue((previous) => {
      const next = mergeSyncJobs(
        previous,
        job,
        inFlightSyncJobIdsRef.current,
      );
      persistSyncQueue(next);
      return next;
    });
  }, [persistSyncQueue]);

  return {
    markSettlementSynced, removeSettlementAdjustmentOrders, markExpenseSynced, markPurchaseSynced, 
    replaceRemotePurchases, upsertRemoteOrder, upsertRemotePurchase, upsertRemoteExpense, 
    upsertRemoteSettlement, removeRemotePurchase, removeRemoteExpense, upsertSyncedProduct, 
    removeSyncedProduct, markProductSynced, markInventoryAdjustmentSynced, 
    markInventoryDestructionSynced, upsertRemoteInventoryAdjustment, upsertRemoteInventoryDestruction, 
    markEmployeeSynced, upsertSyncedEmployee, markEmployeeAbsenceSynced, upsertSyncedEmployeeAbsence, 
    removeSyncedEmployeeAbsence, markEmployeeWithdrawalSynced, upsertSyncedEmployeeWithdrawal, 
    removeSyncedEmployeeWithdrawal, enqueueJob, 
  };
}
