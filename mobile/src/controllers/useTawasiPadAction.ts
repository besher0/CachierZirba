import { AuthSession, CreateOrderPayload, LocalOrder, SyncJob } from "../types";
import { formatMoney, makeId, parseNumberInput } from "../support/appSupport";

interface UseTawasiPadActionInput {
  session: AuthSession | null;
  isBuildingOrderRef: React.RefObject<boolean>;
  setStatusMessage: React.Dispatch<React.SetStateAction<string>>;
  selectedStoreId: string;
  setOrders: React.Dispatch<React.SetStateAction<LocalOrder[]>>;
  posPadInput: string;
  setPosPadInput: React.Dispatch<React.SetStateAction<string>>;
  setPendingMultiplier: React.Dispatch<React.SetStateAction<number | null>>;
  setPendingAmountValue: React.Dispatch<React.SetStateAction<number | null>>;
  setIsRefundMode: React.Dispatch<React.SetStateAction<boolean>>;
  isCashier: boolean;
  assignedStoreId: string | null;
  persistOrders: (next: LocalOrder[]) => void;
  releaseOrderBuildLock: () => void;
  enqueueJob: (job: SyncJob) => void;
}

export function useTawasiPadAction(input: UseTawasiPadActionInput) {
  const {
    session, isBuildingOrderRef, setStatusMessage, selectedStoreId, setOrders, posPadInput, 
    setPosPadInput, setPendingMultiplier, setPendingAmountValue, setIsRefundMode, isCashier, 
    assignedStoreId, persistOrders, releaseOrderBuildLock, enqueueJob, 
  } = input;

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

  return {
    addTawasiSupplyFromPad, 
  };
}
