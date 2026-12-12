import { ApiError, addStoreCashCarry } from "../services/api";
import { Store } from "../types";
import { formatMoney, parseNumberInput } from "../support/appSupport";

interface UsePosKeypadInput {
  isOnline: boolean;
  setStatusMessage: React.Dispatch<React.SetStateAction<string>>;
  setStores: React.Dispatch<React.SetStateAction<Store[]>>;
  selectedStoreId: string;
  setDiscountInput: React.Dispatch<React.SetStateAction<string>>;
  setPosPadInput: React.Dispatch<React.SetStateAction<string>>;
  posPadInput: string;
  setPendingMultiplier: React.Dispatch<React.SetStateAction<number | null>>;
  setPendingAmountValue: React.Dispatch<React.SetStateAction<number | null>>;
  setCashCarryByStore: React.Dispatch<React.SetStateAction<Record<string, number>>>;
  setCashBoxInput: React.Dispatch<React.SetStateAction<string>>;
  authToken: string;
  isCashier: boolean;
  assignedStoreId: string | null;
  logout: (message: string) => void;
}

export function usePosKeypad(input: UsePosKeypadInput) {
  const {
    isOnline, setStatusMessage, setStores, selectedStoreId, setDiscountInput, setPosPadInput, 
    posPadInput, setPendingMultiplier, setPendingAmountValue, setCashCarryByStore, setCashBoxInput, 
    authToken, isCashier, assignedStoreId, logout, 
  } = input;

  const pushPadToken = (token: string) => {
    setPosPadInput((previous) => {
      if (token === "." && previous.includes(".")) {
        return previous;
      }

      const next = `${previous}${token}`.slice(0, 12);
      return next;
    });
  };

  const backspacePad = () => {
    setPosPadInput((previous) => previous.slice(0, -1));
  };

  const clearPad = () => {
    setPosPadInput("");
    setPendingMultiplier(null);
    setPendingAmountValue(null);
  };

  const applyDiscountFromPad = () => {
    if (!posPadInput.trim()) {
      setStatusMessage("أدخل رقم الحسم أولاً من لوحة الأرقام.");
      return;
    }

    const discountValue = parseNumberInput(posPadInput);
    setDiscountInput(String(discountValue));
    setPosPadInput("");
    setStatusMessage(`تم ضبط الحسم على ${discountValue}.`);
  };

  const activateMultiply = () => {
    if (!posPadInput.trim()) {
      setStatusMessage("أدخل رقم الكمية أولاً ثم اضغط ضرب.");
      return;
    }

    const multiplier = parseNumberInput(posPadInput);
    if (multiplier <= 0) {
      setStatusMessage("قيمة الضرب غير صالحة.");
      return;
    }

    setPendingMultiplier(multiplier);
    setPendingAmountValue(null);
    setPosPadInput("");
    setStatusMessage(`وضع الكمية مفعل: اختر منتجاً لإضافة ${multiplier}.`);
  };

  const activateAmountMode = () => {
    if (!posPadInput.trim()) {
      setStatusMessage("أدخل مبلغ البيع أولاً ثم اضغط مبلغ.");
      return;
    }

    const amountValue = parseNumberInput(posPadInput);
    if (amountValue <= 0) {
      setStatusMessage("مبلغ البيع غير صالح.");
      return;
    }

    setPendingAmountValue(amountValue);
    setPendingMultiplier(null);
    setPosPadInput("");
    setStatusMessage(
      `وضع المبلغ مفعل: اختر منتجاً للبيع بقيمة ${formatMoney(amountValue)}.`,
    );
  };

  const roundPadValue = async () => {
    if (!posPadInput.trim()) {
      setStatusMessage("أدخل مبلغاً أولاً لإضافته إلى الكاش.");
      return;
    }

    const cashValue = parseNumberInput(posPadInput);
    if (cashValue <= 0) {
      setStatusMessage("قيمة الكاش غير صالحة.");
      return;
    }

    const effectiveStoreId = isCashier
      ? assignedStoreId ?? ""
      : selectedStoreId;
    if (!effectiveStoreId) {
      setStatusMessage("اختر الفرع قبل إضافة الكاش المدوّر.");
      return;
    }

    setCashCarryByStore((previous) => ({
      ...previous,
      [effectiveStoreId]: Number(
        ((previous[effectiveStoreId] ?? 0) + cashValue).toFixed(2),
      ),
    }));
    setCashBoxInput((previous) => {
      const previousValue = parseNumberInput(previous);
      return String(Number((previousValue + cashValue).toFixed(2)));
    });
    setPosPadInput("");
    setPendingMultiplier(null);
    setPendingAmountValue(null);
    if (isOnline && authToken) {
      try {
        const updatedStore = await addStoreCashCarry(
          authToken,
          effectiveStoreId,
          cashValue,
        );
        setCashCarryByStore((previous) => ({
          ...previous,
          [effectiveStoreId]: Number(
            (updatedStore.cashCarryAmount ?? 0).toFixed(2),
          ),
        }));
        setStores((previous) =>
          previous.map((store) =>
            store.id === effectiveStoreId ? updatedStore : store,
          ),
        );
        setStatusMessage(
          `تمت إضافة ${formatMoney(cashValue)} إلى المدوّر ومزامنته مع الفرع.`,
        );
        return;
      } catch (error: unknown) {
        if (error instanceof ApiError && error.status === 401) {
          logout("انتهت الجلسة. حُفظ المدوّر على هذا الجهاز فقط.");
          return;
        }
      }
    }

    setStatusMessage(
      `تمت إضافة ${formatMoney(cashValue)} محلياً؛ ستحتاج المزامنة عند توفر الاتصال.`,
    );
  };

  return {
    pushPadToken, backspacePad, clearPad, applyDiscountFromPad, activateMultiply, activateAmountMode, 
    roundPadValue, 
  };
}
