import { STORAGE_KEYS } from "../config";
import { ApiError, postDailySettlement } from "../services/api";
import { ApiDailySettlement, ApiOrder, AuthSession, CreateDailySettlementPayload, CreateOrderPayload, EmployeeWithdrawalEntry, LocalDailySettlement, LocalOrder, LocalProduct, SyncJob } from "../types";
import { toIsoDateOnlyInTimeZone } from "../utils/businessDate";
import { getActualSettlementCarryForwardAmount, PieceStockAuditRow } from "../models/settlement";
import { buildSettlementAdjustmentOrders } from "./settlementController";
import { isClientIdentifierConflict, isExistingSettlementConflict } from "./syncQueuePolicy";
import { ExpenseRow, OrderHistoryRow, ProductSupplyRow, PurchaseRow, formatMoney, makeId, parseNumberInput, saveArray } from "../support/appSupport";
import { MAX_SYNC_JOB_RETRIES, DailySettlementRefreshOptions } from "./controllerShared";

interface UseSettlementActionsInput {
  session: AuthSession | null;
  isOnline: boolean;
  setStatusMessage: React.Dispatch<React.SetStateAction<string>>;
  selectedStoreId: string;
  setOrders: React.Dispatch<React.SetStateAction<LocalOrder[]>>;
  setDailySettlements: React.Dispatch<React.SetStateAction<LocalDailySettlement[]>>;
  setCashCarryByStore: React.Dispatch<React.SetStateAction<Record<string, number>>>;
  cashBoxInput: string;
  setCashBoxInput: React.Dispatch<React.SetStateAction<string>>;
  sharesInput: string;
  setSharesInput: React.Dispatch<React.SetStateAction<string>>;
  actualRemainingInput: string;
  setActualRemainingInput: React.Dispatch<React.SetStateAction<string>>;
  settlementNoteInput: string;
  setSettlementNoteInput: React.Dispatch<React.SetStateAction<string>>;
  products: LocalProduct[];
  setSettlementActualInputs: React.Dispatch<React.SetStateAction<Record<string, string>>>;
  setSelectedInventoryDestructionProductId: React.Dispatch<React.SetStateAction<string>>;
  setInventoryDestructionQuantityInput: React.Dispatch<React.SetStateAction<string>>;
  setInventoryDestructionNoteInput: React.Dispatch<React.SetStateAction<string>>;
  setInventoryDestructionInputs: React.Dispatch<React.SetStateAction<Record<string, string>>>;
  setInventoryDestructionNoteInputs: React.Dispatch<React.SetStateAction<Record<string, string>>>;
  authToken: string;
  isCashier: boolean;
  assignedStoreId: string | null;
  settlementCycleStartIso: string | null;
  carryInAmount: number;
  ordersInCurrentCycle: OrderHistoryRow[];
  expensesInCurrentCycle: ExpenseRow[];
  purchasesInCurrentCycle: PurchaseRow[];
  withdrawalsInCurrentCycle: EmployeeWithdrawalEntry[];
  productSupplyRows: ProductSupplyRow[];
  todayExpensesTotal: number;
  todayPurchasesTotal: number;
  todayTawasiTotal: number;
  todayEmployeeWithdrawalsTotal: number;
  pieceStockAuditRows: PieceStockAuditRow[];
  settlementSalesTotalWithAudit: number;
  settlementRefundTotalWithAudit: number;
  settlementExpectedRevenueAmount: number;
  logout: (message: string) => void;
  persistOrders: (next: LocalOrder[]) => void;
  submitOrderWithReceipt: (token: string, payload: CreateOrderPayload) => Promise<ApiOrder | undefined>;
  markSettlementSynced: (referenceId: string) => void;
  removeSettlementAdjustmentOrders: (createdAt: string, storeId: string) => void;
  upsertRemoteSettlement: (settlement: ApiDailySettlement) => void;
  enqueueJob: (job: SyncJob) => void;
  refreshStoresData: () => Promise<boolean>;
  refreshOrdersData: () => Promise<boolean>;
  refreshDailySettlementsData: (options?: DailySettlementRefreshOptions) => Promise<boolean>;
  refreshDashboardData: () => Promise<boolean | undefined>;
}

export function useSettlementActions(input: UseSettlementActionsInput) {
  const {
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
  } = input;

  const submitDailySettlement = async () => {
    if (!session) {
      setStatusMessage('سجّل الدخول أولاً.');
      return;
    }

    const effectiveStoreId = isCashier ? assignedStoreId ?? '' : selectedStoreId;
    if (!effectiveStoreId) {
      setStatusMessage('اختر المحل قبل تسجيل تسوية اليوم.');
      return;
    }

    if (!cashBoxInput || !sharesInput || !actualRemainingInput.trim()) {
      setStatusMessage('أدخل قيمة الصندوق والحصص والمبلغ المتبقي الفعلي قبل الحفظ.');
      return;
    }

    const createdAt = new Date().toISOString();
    const clientClosureId = makeId('close');
    const businessDate = toIsoDateOnlyInTimeZone(new Date(createdAt));
    const cashBoxAmount = parseNumberInput(cashBoxInput);
    const sharesAmount = parseNumberInput(sharesInput);
    const actualRemainingAmount = Number(parseNumberInput(actualRemainingInput).toFixed(2));
    if (actualRemainingAmount < 0) {
      setStatusMessage('المبلغ المتبقي الفعلي يجب أن يكون صفراً أو أكبر.');
      return;
    }
    const distributedAmount = Number((cashBoxAmount + sharesAmount).toFixed(2));
    const carryForwardAmount = getActualSettlementCarryForwardAmount(
      actualRemainingAmount,
      cashBoxAmount,
      sharesAmount,
    );

    const adjustmentRows = isCashier
      ? pieceStockAuditRows.filter(
          (row) =>
            row.unitType === "PIECE" &&
            row.diffQty !== null &&
            Math.abs(row.diffQty) > 0,
        )
      : [];
    const { adjustmentRecords, adjustmentJobs } = buildSettlementAdjustmentOrders({
      adjustmentRows,
      products,
      storeId: effectiveStoreId,
      cashierName: session.user.displayName,
      createdAt,
      makeId,
    });

    if (adjustmentRecords.length > 0) {
      setOrders((previous) => {
        const next = [...adjustmentRecords, ...previous];
        persistOrders(next);
        return next;
      });
    }

    const auditQuantityByProductId = new Map(
      pieceStockAuditRows.map((row) => [
        row.productId,
        row.actualQty ?? row.expectedQty,
      ]),
    );
    const inventorySnapshots = productSupplyRows
      .map((row) => {
        const product = products.find(
          (item) =>
            item.id === row.productId ||
            item.clientProductId === row.productId,
        );
        if (!product) {
          return null;
        }

        return {
          productClientId: product.clientProductId,
          quantity: Number(
            (auditQuantityByProductId.get(row.productId) ?? row.remainingQty).toFixed(3),
          ),
        };
      })
      .filter(
        (item): item is { productClientId: string; quantity: number } =>
          item !== null,
      );

    const payload: CreateDailySettlementPayload = {
      clientClosureId,
      storeId: effectiveStoreId,
      businessDate,
      cashBoxAmount,
      sharesAmount,
      actualRemainingAmount,
      expectedRevenue: settlementExpectedRevenueAmount,
      carryInAmount,
      cycleStartedAt: settlementCycleStartIso,
      salesAmount: settlementSalesTotalWithAudit,
      refundAmount: settlementRefundTotalWithAudit,
      expensesAmount: Number(todayExpensesTotal.toFixed(2)),
      purchasesAmount: Number(todayPurchasesTotal.toFixed(2)),
      tawasiAmount: Number(todayTawasiTotal.toFixed(2)),
      employeeWithdrawalsAmount: Number(
        todayEmployeeWithdrawalsTotal.toFixed(2),
      ),
      ordersCount: ordersInCurrentCycle.length,
      expensesCount: expensesInCurrentCycle.length,
      purchasesCount: purchasesInCurrentCycle.filter(
        (item) =>
          item.purchaseKind !== "PAYMENT" &&
          item.purchaseKind !== "STOCK_ONLY",
      ).length,
      withdrawalsCount: withdrawalsInCurrentCycle.length,
      paymentsAmount: Number(
        purchasesInCurrentCycle
          .reduce((sum, item) => sum + item.paymentAmount, 0)
          .toFixed(2),
      ),
      inventorySnapshots,
      note: settlementNoteInput.trim() || undefined,
      syncedAt: createdAt,
    };

    const localSettlement: LocalDailySettlement = {
      ...payload,
      synced: false,
      createdLocallyAt: createdAt,
    };

    setDailySettlements((previous) => {
      const withoutSameDay = previous.filter(
        (item) => !(item.storeId === effectiveStoreId && item.businessDate === businessDate),
      );
      const next = [localSettlement, ...withoutSameDay];
      void saveArray(STORAGE_KEYS.dailySettlements, next);
      return next;
    });

    setCashBoxInput('');
    setSharesInput('');
    setActualRemainingInput('');
    setSettlementNoteInput('');
    setCashCarryByStore((previous) => ({
      ...previous,
      [effectiveStoreId]: carryForwardAmount,
    }));
    setSettlementActualInputs({});
    setSelectedInventoryDestructionProductId("");
    setInventoryDestructionQuantityInput("");
    setInventoryDestructionNoteInput("");
    setInventoryDestructionInputs({});
    setInventoryDestructionNoteInputs({});

    const syncJob: SyncJob = {
      id: makeId('job'),
      referenceId: clientClosureId,
      retries: 0,
      createdAt,
      entity: 'DAILY_SETTLEMENT',
      action: 'CREATE',
      payload,
    };

    const postedAdjustmentJobIds = new Set<string>();
    let postedSettlement = false;

    if (isOnline && authToken) {
      try {
        const settlement = await postDailySettlement(authToken, payload);
        postedSettlement = true;
        upsertRemoteSettlement(settlement);
        markSettlementSynced(clientClosureId);

        for (const job of adjustmentJobs) {
          await submitOrderWithReceipt(authToken, job.payload as CreateOrderPayload);
          postedAdjustmentJobIds.add(job.id);
        }

        setStatusMessage(
          adjustmentRecords.length > 0
            ? `تم تسجيل التسوية، وتوليد ${adjustmentRecords.length} حركة ضبط جرد. رصيد المدوّر الجديد: ${formatMoney(carryForwardAmount)}.`
            : `تم تسجيل تسوية اليوم في السيرفر. رصيد المدوّر الجديد: ${formatMoney(carryForwardAmount)}.`,
        );
        void refreshDashboardData();
        void refreshOrdersData();
        void refreshDailySettlementsData();
        return;
      } catch (error: unknown) {
        if (
          !postedSettlement &&
          error instanceof ApiError &&
          isExistingSettlementConflict(error.status, error.bodyText)
        ) {
          markSettlementSynced(clientClosureId);
          removeSettlementAdjustmentOrders(createdAt, effectiveStoreId);
          void refreshDailySettlementsData();
          void refreshStoresData();
          setStatusMessage(
            "طھظ… ط¥ظ„ط؛ط§ط، ط§ظ„طھط³ظˆظٹط© ط§ظ„ظ…ط­ظ„ظٹط© ظ„ط£ظ† ط§ظ„ط³ظٹط±ظپط± ظٹط­طھظˆظٹ طھط³ظˆظٹط© ظ…ط³ط¬ظ„ط© ظ„ظ‡ط°ط§ ط§ظ„ظٹظˆظ….",
          );
          return;
        }

        adjustmentJobs
          .filter((job) => !postedAdjustmentJobIds.has(job.id))
          .forEach((job) => enqueueJob(job));
        if (!postedSettlement) {
          enqueueJob(
            error instanceof ApiError && isClientIdentifierConflict(error.status, error.bodyText)
              ? { ...syncJob, retries: MAX_SYNC_JOB_RETRIES, permanentFailure: true }
              : syncJob,
          );
        }

        if (error instanceof ApiError && error.status === 401) {
          logout('انتهت الجلسة وتم حفظ التسوية محلياً لحين تسجيل الدخول.');
          return;
        }

        setStatusMessage('تم حفظ التسوية محلياً وسيتم رفعها تلقائياً.');
        return;
      }
    }

    enqueueJob(syncJob);
    adjustmentJobs.forEach((job) => enqueueJob(job));
    setStatusMessage(
      adjustmentRecords.length > 0
        ? `لا يوجد إنترنت: تم تخزين التسوية وتوليد ${adjustmentRecords.length} حركة ضبط محلياً. رصيد المدوّر الجديد: ${formatMoney(carryForwardAmount)}.`
        : `لا يوجد إنترنت: تم تخزين التسوية محلياً. رصيد المدوّر الجديد: ${formatMoney(carryForwardAmount)}.`,
    );
  };

  return {
    submitDailySettlement, 
  };
}
