import { STORAGE_KEYS } from "../config";
import { ApiError, postInventoryAdjustment, postInventoryDestruction } from "../services/api";
import { ApiInventoryAdjustment, ApiInventoryDestruction, AuthSession, CreateInventoryAdjustmentPayload, CreateInventoryDestructionPayload, LocalInventoryAdjustment, LocalInventoryDestruction, LocalProduct, SyncJob } from "../types";
import { ProductSupplyRow, formatQuantity, makeId, normalizeNumericInputText, parseNumberInput, saveArray } from "../support/appSupport";

interface UseInventoryActionsInput {
  session: AuthSession | null;
  isOnline: boolean;
  setStatusMessage: React.Dispatch<React.SetStateAction<string>>;
  selectedStoreId: string;
  setInventoryAdjustments: React.Dispatch<React.SetStateAction<LocalInventoryAdjustment[]>>;
  setInventoryDestructions: React.Dispatch<React.SetStateAction<LocalInventoryDestruction[]>>;
  setQueue: React.Dispatch<React.SetStateAction<SyncJob[]>>;
  products: LocalProduct[];
  setSettlementActualInputs: React.Dispatch<React.SetStateAction<Record<string, string>>>;
  settlementActualInputs: Record<string, string>;
  selectedInventoryDestructionProductId: string;
  setSelectedInventoryDestructionProductId: React.Dispatch<React.SetStateAction<string>>;
  setInventoryDestructionQuantityInput: React.Dispatch<React.SetStateAction<string>>;
  inventoryDestructionQuantityInput: string;
  inventoryDestructionNoteInput: string;
  setInventoryDestructionNoteInput: React.Dispatch<React.SetStateAction<string>>;
  setInventoryDestructionInputs: React.Dispatch<React.SetStateAction<Record<string, string>>>;
  setInventoryDestructionNoteInputs: React.Dispatch<React.SetStateAction<Record<string, string>>>;
  authToken: string;
  isAdmin: boolean;
  isCashier: boolean;
  canManageInventory: boolean;
  assignedStoreId: string | null;
  productSupplyRows: ProductSupplyRow[];
  logout: (message: string) => void;
  persistSyncQueue: (next: SyncJob[]) => void;
  markInventoryAdjustmentSynced: (clientAdjustmentId: string) => void;
  markInventoryDestructionSynced: (clientDestructionId: string) => void;
  upsertRemoteInventoryAdjustment: (adjustment: ApiInventoryAdjustment) => void;
  upsertRemoteInventoryDestruction: (destruction: ApiInventoryDestruction) => void;
  enqueueJob: (job: SyncJob) => void;
}

export function useInventoryActions(input: UseInventoryActionsInput) {
  const {
    session, isOnline, setStatusMessage, selectedStoreId, setInventoryAdjustments, 
    setInventoryDestructions, setQueue, products, setSettlementActualInputs, settlementActualInputs, 
    selectedInventoryDestructionProductId, setSelectedInventoryDestructionProductId, 
    setInventoryDestructionQuantityInput, inventoryDestructionQuantityInput, 
    inventoryDestructionNoteInput, setInventoryDestructionNoteInput, setInventoryDestructionInputs, 
    setInventoryDestructionNoteInputs, authToken, isAdmin, isCashier, canManageInventory, 
    assignedStoreId, productSupplyRows, logout, persistSyncQueue, markInventoryAdjustmentSynced, 
    markInventoryDestructionSynced, upsertRemoteInventoryAdjustment, upsertRemoteInventoryDestruction, 
    enqueueJob, 
  } = input;

  const updateSettlementActualInput = (productId: string, value: string) => {
    const normalized = normalizeNumericInputText(value);
    if (normalized && !/^\d*\.?\d*$/.test(normalized)) {
      return;
    }

    setSettlementActualInputs((previous) => ({
      ...previous,
      [productId]: normalized,
    }));
  };

  const updateInventoryDestructionInput = (
    productId: string,
    value: string,
  ) => {
    const normalized = normalizeNumericInputText(value);
    if (normalized && !/^\d*\.?\d*$/.test(normalized)) {
      return;
    }

    setInventoryDestructionInputs((previous) => ({
      ...previous,
      [productId]: normalized,
    }));
  };

  const updateInventoryDestructionNoteInput = (
    productId: string,
    value: string,
  ) => {
    setInventoryDestructionNoteInputs((previous) => ({
      ...previous,
      [productId]: value,
    }));
  };

  const updateInventoryDestructionQuantityInput = (value: string) => {
    const normalized = normalizeNumericInputText(value);
    if (normalized && !/^\d*\.?\d*$/.test(normalized)) {
      return;
    }

    setInventoryDestructionQuantityInput(normalized);
  };

  const recordInventoryDestruction = async () => {
    if (!canManageInventory || !session) {
      return;
    }

    const productId = selectedInventoryDestructionProductId;
    if (!productId) {
      setStatusMessage("ط§ط®طھط± ط§ظ„ظ…ظ†طھط¬ ط§ظ„ظ…ط±ط§ط¯ ط¥طھظ„ط§ظپظ‡ ط£ظˆظ„ط§ظ‹.");
      return;
    }

    const rawValue = inventoryDestructionQuantityInput.trim();
    if (!rawValue || !/^\d+(?:\.\d+)?$/.test(rawValue)) {
      setStatusMessage("أدخل كمية إتلاف صحيحة أولاً.");
      return;
    }

    const effectiveStoreId = isCashier ? assignedStoreId ?? "" : selectedStoreId;
    const product = products.find(
      (item) => item.clientProductId === productId || item.id === productId,
    );
    const stockRow = productSupplyRows.find(
      (item) => item.productId === productId,
    );
    if (!effectiveStoreId || !product || !stockRow) {
      setStatusMessage("تعذر تحديد المنتج أو الفرع لتسجيل الإتلاف.");
      return;
    }

    const quantity = Number(parseNumberInput(rawValue).toFixed(3));
    if (quantity <= 0) {
      setStatusMessage("كمية الإتلاف يجب أن تكون أكبر من صفر.");
      return;
    }
    if (quantity > stockRow.remainingQty) {
      setStatusMessage(
        `كمية الإتلاف أكبر من الرصيد المتاح (${formatQuantity(Math.max(stockRow.remainingQty, 0))}).`,
      );
      return;
    }

    const note = inventoryDestructionNoteInput.trim();
    const now = new Date().toISOString();
    const clientDestructionId = makeId("destroy");
    const payload: CreateInventoryDestructionPayload = {
      clientDestructionId,
      storeId: effectiveStoreId,
      productClientId: product.clientProductId,
      quantity,
      note: note || undefined,
      destroyedAt: now,
      syncedAt: now,
    };
    const localDestruction: LocalInventoryDestruction = {
      ...payload,
      synced: false,
      createdLocallyAt: now,
    };
    const syncJob: SyncJob = {
      id: makeId("job"),
      referenceId: clientDestructionId,
      retries: 0,
      createdAt: now,
      entity: "INVENTORY_DESTRUCTION",
      action: "CREATE",
      payload,
    };

    setSelectedInventoryDestructionProductId("");
    setInventoryDestructionQuantityInput("");
    setInventoryDestructionNoteInput("");
    setInventoryDestructions((previous) => {
      const next = [localDestruction, ...previous];
      void saveArray(STORAGE_KEYS.inventoryDestructions, next);
      return next;
    });

    if (!isOnline || !authToken) {
      enqueueJob(syncJob);
      setStatusMessage(
        `تم تسجيل إتلاف ${formatQuantity(quantity)} من ${product.name} محلياً وسيتم رفعه عند عودة الاتصال.`,
      );
      return;
    }

    try {
      const destruction = await postInventoryDestruction(authToken, payload);
      upsertRemoteInventoryDestruction(destruction);
      markInventoryDestructionSynced(clientDestructionId);
      setQueue((previous) => {
        const next = previous.filter(
          (job) =>
            !(
              (job.entity ?? job.type) === "INVENTORY_DESTRUCTION" &&
              job.referenceId === clientDestructionId
            ),
        );
        if (next.length !== previous.length) {
          persistSyncQueue(next);
        }
        return next;
      });
      setStatusMessage(
        `تم تسجيل إتلاف ${formatQuantity(quantity)} من ${product.name}. لا يؤثر الإتلاف على نتيجة التسوية.`,
      );
    } catch (error: unknown) {
      enqueueJob(syncJob);
      if (error instanceof ApiError && error.status === 401) {
        logout("انتهت الجلسة وتم حفظ الإتلاف محلياً.");
        return;
      }
      setStatusMessage(
        `تم حفظ إتلاف ${product.name} محلياً وسيتم رفعه تلقائياً.`,
      );
    }
  };

  const commitInventoryAdjustment = async (productId: string) => {
    if (!isAdmin || !session) {
      return;
    }

    const rawValue = settlementActualInputs[productId]?.trim() ?? "";
    if (!rawValue) {
      return;
    }
    if (!/^\d+(?:\.\d+)?$/.test(rawValue)) {
      setStatusMessage("أدخل كمية مخزون صحيحة قبل مغادرة الخانة.");
      return;
    }

    const effectiveStoreId = selectedStoreId;
    const product = products.find(
      (item) => item.clientProductId === productId || item.id === productId,
    );
    const stockRow = productSupplyRows.find(
      (item) => item.productId === productId,
    );
    if (!effectiveStoreId || !product || !stockRow) {
      setStatusMessage("تعذر تحديد المنتج أو الفرع لضبط المخزون.");
      return;
    }

    const actualQuantity = Number(parseNumberInput(rawValue).toFixed(3));
    if (actualQuantity < 0) {
      setStatusMessage("كمية المخزون الفعلية يجب أن تكون صفراً أو أكبر.");
      return;
    }

    setSettlementActualInputs((previous) => {
      const next = { ...previous };
      delete next[productId];
      return next;
    });
    setInventoryDestructionInputs((previous) => {
      const next = { ...previous };
      delete next[productId];
      return next;
    });
    setInventoryDestructionNoteInputs((previous) => {
      const next = { ...previous };
      delete next[productId];
      return next;
    });

    if (actualQuantity === stockRow.remainingQty) {
      setStatusMessage(`مخزون ${product.name} مطابق ولا يحتاج إلى ضبط.`);
      return;
    }

    const now = new Date().toISOString();
    const clientAdjustmentId = makeId("stock");
    const payload: CreateInventoryAdjustmentPayload = {
      clientAdjustmentId,
      storeId: effectiveStoreId,
      productClientId: product.clientProductId,
      actualQuantity,
      adjustedAt: now,
      syncedAt: now,
    };
    const localAdjustment: LocalInventoryAdjustment = {
      ...payload,
      synced: false,
      createdLocallyAt: now,
    };
    const queueReference = `${effectiveStoreId}:${product.clientProductId}`;
    const syncJob: SyncJob = {
      id: makeId("job"),
      referenceId: queueReference,
      retries: 0,
      createdAt: now,
      entity: "INVENTORY_ADJUSTMENT",
      action: "CREATE",
      payload,
    };

    setInventoryAdjustments((previous) => {
      const withoutOlderPending = previous.filter(
        (item) =>
          !(
            item.storeId === effectiveStoreId &&
            item.productClientId === product.clientProductId &&
            !item.synced
          ),
      );
      const next = [localAdjustment, ...withoutOlderPending];
      void saveArray(STORAGE_KEYS.inventoryAdjustments, next);
      return next;
    });
    setStatusMessage(
      `تم اعتماد مخزون ${product.name}: ${formatQuantity(actualQuantity)}.`,
    );

    if (!isOnline || !authToken) {
      enqueueJob(syncJob);
      setStatusMessage(
        `تم ضبط مخزون ${product.name} محلياً وسيتم رفعه عند عودة الاتصال.`,
      );
      return;
    }

    try {
      const adjustment = await postInventoryAdjustment(authToken, payload);
      upsertRemoteInventoryAdjustment(adjustment);
      markInventoryAdjustmentSynced(clientAdjustmentId);
      setQueue((previous) => {
        const next = previous.filter(
          (job) =>
            !(
              (job.entity ?? job.type) === "INVENTORY_ADJUSTMENT" &&
              job.referenceId === queueReference
            ),
        );
        if (next.length !== previous.length) {
          persistSyncQueue(next);
        }
        return next;
      });
      setStatusMessage(
        `تم ضبط مخزون ${product.name} إلى ${formatQuantity(actualQuantity)} ومزامنته.`,
      );
    } catch (error: unknown) {
      enqueueJob(syncJob);
      if (error instanceof ApiError && error.status === 401) {
        logout("انتهت الجلسة وتم حفظ ضبط المخزون محلياً.");
        return;
      }
      setStatusMessage(
        `تم ضبط مخزون ${product.name} محلياً وسيتم رفعه تلقائياً.`,
      );
    }
  };

  return {
    updateSettlementActualInput, updateInventoryDestructionInput, updateInventoryDestructionNoteInput, 
    updateInventoryDestructionQuantityInput, recordInventoryDestruction, commitInventoryAdjustment, 
  };
}
