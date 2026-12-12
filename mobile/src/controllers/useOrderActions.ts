import { AuthSession, CartItem, CreateOrderPayload, LocalOrder, LocalProduct, SyncJob } from "../types";
import { makeId, parseNumberInput } from "../support/appSupport";

interface UseOrderActionsInput {
  session: AuthSession | null;
  isBuildingOrderRef: React.RefObject<boolean>;
  setStatusMessage: React.Dispatch<React.SetStateAction<string>>;
  selectedStoreId: string;
  setOrders: React.Dispatch<React.SetStateAction<LocalOrder[]>>;
  setCart: React.Dispatch<React.SetStateAction<CartItem[]>>;
  cart: CartItem[];
  setDiscountInput: React.Dispatch<React.SetStateAction<string>>;
  discountInput: string;
  setPosPadInput: React.Dispatch<React.SetStateAction<string>>;
  setPendingMultiplier: React.Dispatch<React.SetStateAction<number | null>>;
  setPendingAmountValue: React.Dispatch<React.SetStateAction<number | null>>;
  setIsRefundMode: React.Dispatch<React.SetStateAction<boolean>>;
  isRefundMode: boolean;
  setProductOrderByStore: React.Dispatch<React.SetStateAction<Record<string, string[]>>>;
  isCashier: boolean;
  assignedStoreId: string | null;
  subtotal: number;
  total: number;
  persistOrders: (next: LocalOrder[]) => void;
  releaseOrderBuildLock: () => void;
  enqueueJob: (job: SyncJob) => void;
}

export function useOrderActions(input: UseOrderActionsInput) {
  const {
    session, isBuildingOrderRef, setStatusMessage, selectedStoreId, setOrders, setCart, cart, 
    setDiscountInput, discountInput, setPosPadInput, setPendingMultiplier, setPendingAmountValue, 
    setIsRefundMode, isRefundMode, setProductOrderByStore, isCashier, assignedStoreId, subtotal, total, 
    persistOrders, releaseOrderBuildLock, enqueueJob, 
  } = input;

  const handlePosProductDragEnd = ({ data }: { data: LocalProduct[] }) => {
    if (!selectedStoreId) {
      return;
    }

    setProductOrderByStore((previous) => ({
      ...previous,
      [selectedStoreId]: data.map((item) => item.id),
    }));
    setStatusMessage("تم حفظ ترتيب المنتجات محلياً على هذا الجهاز.");
  };

  const decreaseProductInCart = (productId: string) => {
    setCart((previous) =>
      previous
        .map((item) => {
          if (item.id !== productId) {
            return item;
          }

          const quantity = Math.max(item.quantity - 1, 0);
          return {
            ...item,
            quantity,
            lineTotal:
              item.lineTotal === undefined
                ? undefined
                : quantity === 0
                ? 0
                : Math.max(
                    item.lineTotal - item.price,
                    0,
                  ),
          };
        })
        .filter((item) => item.quantity > 0),
    );
  };

  const cancelCurrentOrder = () => {
    if (cart.length === 0) {
      setStatusMessage("السلة فارغة بالفعل.");
      return;
    }

    setCart([]);
    setDiscountInput("0");
    setPosPadInput("");
    setPendingMultiplier(null);
    setPendingAmountValue(null);
    setIsRefundMode(false);
    setStatusMessage("تم إلغاء الطلب ومسح السلة.");
  };

  const submitOrder = async () => {
    if (isBuildingOrderRef.current) {
      return;
    }

    if (!session) {
      setStatusMessage('سجّل الدخول أولاً.');
      return;
    }

    const effectiveStoreId = isCashier ? assignedStoreId ?? '' : selectedStoreId;
    if (!effectiveStoreId) {
      setStatusMessage('اختر المحل أولاً قبل تسجيل الطلب.');
      return;
    }

    if (cart.length === 0) {
      setStatusMessage('السلة فارغة، أضف منتجات قبل الحفظ.');
      return;
    }

    isBuildingOrderRef.current = true;
    const orderedAt = new Date().toISOString();
    const clientOrderId = makeId('order');
    const payload: CreateOrderPayload = {
      clientOrderId,
      storeId: effectiveStoreId,
      cashierName: session.user.displayName,
      status: isRefundMode ? 'REFUNDED' : 'COMPLETED',
      paymentMethod: 'CASH',
      subtotal,
      discount: parseNumberInput(discountInput),
      tax: 0,
      total,
      items: cart.map((item) => ({
        ...(item.clientProductId ? { productClientId: item.clientProductId } : {}),
        productName: item.name,
        quantity: item.quantity,
        unitPrice: item.price,
        lineTotal: item.lineTotal ?? item.quantity * item.price,
      })),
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

    setCart([]);
    setDiscountInput('0');
    setPosPadInput('');
    setPendingMultiplier(null);
    setPendingAmountValue(null);
    setIsRefundMode(false);

    const syncJob: SyncJob = {
      id: makeId('job'),
      referenceId: clientOrderId,
      retries: 0,
      createdAt: orderedAt,
      entity: 'ORDER',
      action: 'CREATE',
      payload,
    };

    enqueueJob(syncJob);
    releaseOrderBuildLock();
    setStatusMessage('تم حفظ الطلب محلياً وجاري رفعه بالخلفية.');
    return;

  };

  return {
    handlePosProductDragEnd, decreaseProductInCart, cancelCurrentOrder, submitOrder, 
  };
}
