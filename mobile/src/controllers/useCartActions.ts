import { CartItem, LocalProduct } from "../types";
import { ICE_CREAM_CART_ITEM_ID, ICE_CREAM_CART_ITEM_NAME, MISC_CART_ITEM_ID, MISC_CART_ITEM_NAME, RENT_CART_ITEM_ID, RENT_CART_ITEM_NAME, formatMoney, normalizeQuantityForUnit, parseNumberInput } from "../support/appSupport";

interface UseCartActionsInput {
  setStatusMessage: React.Dispatch<React.SetStateAction<string>>;
  setCart: React.Dispatch<React.SetStateAction<CartItem[]>>;
  posPadInput: string;
  setPosPadInput: React.Dispatch<React.SetStateAction<string>>;
  pendingMultiplier: number | null;
  setPendingMultiplier: React.Dispatch<React.SetStateAction<number | null>>;
  pendingAmountValue: number | null;
  setPendingAmountValue: React.Dispatch<React.SetStateAction<number | null>>;
  products: LocalProduct[];
}

export function useCartActions(input: UseCartActionsInput) {
  const {
    setStatusMessage, setCart, posPadInput, setPosPadInput, pendingMultiplier, setPendingMultiplier, 
    pendingAmountValue, setPendingAmountValue, products, 
  } = input;

  const addProductToCart = (productId: string) => {
    const product = products.find((entry) => entry.id === productId);
    if (!product) {
      return;
    }

    let quantityToAdd = 1;
    let fixedLineTotalToAdd: number | undefined;
    let operationMessage = "";

    if (pendingMultiplier && pendingMultiplier > 0) {
      quantityToAdd = normalizeQuantityForUnit(
        product.unitType,
        pendingMultiplier,
      );
      if (quantityToAdd <= 0) {
        setStatusMessage(
          product.unitType === "KG"
            ? "قيمة الكمية المدخلة غير صالحة."
            : "منتج القطعة يحتاج كمية أكبر من أو تساوي 1.",
        );
        return;
      }

      operationMessage = `تمت إضافة ${quantityToAdd} من ${product.name}.`;
    } else if (pendingAmountValue && pendingAmountValue > 0) {
      if (product.price <= 0) {
        setStatusMessage("لا يمكن البيع بالمبلغ لأن سعر المنتج غير صالح.");
        return;
      }

      quantityToAdd = normalizeQuantityForUnit(
        product.unitType,
        pendingAmountValue / product.price,
      );
      if (quantityToAdd <= 0) {
        setStatusMessage("تعذر حساب الكمية من المبلغ المدخل.");
        return;
      }

      fixedLineTotalToAdd = pendingAmountValue;
      operationMessage = `تمت إضافة ${product.name} بقيمة ${formatMoney(
        pendingAmountValue,
      )} (كمية ${quantityToAdd}).`;
    } else if (posPadInput.trim()) {
      const directQuantityValue = parseNumberInput(posPadInput);
      if (directQuantityValue <= 0) {
        setStatusMessage("قيمة الكمية المدخلة غير صالحة.");
        return;
      }

      quantityToAdd = normalizeQuantityForUnit(
        product.unitType,
        directQuantityValue,
      );
      if (quantityToAdd <= 0) {
        setStatusMessage(
          product.unitType === "KG"
            ? "قيمة الكمية المدخلة غير صالحة."
            : "منتج القطعة يحتاج كمية أكبر من أو تساوي 1.",
        );
        return;
      }

      operationMessage = `تمت إضافة ${quantityToAdd} من ${product.name}.`;
    }

    setCart((previous) => {
      const found = previous.find((item) => item.id === product.id);

      if (!found) {
        return [
          ...previous,
          {
            ...product,
            quantity: quantityToAdd,
            lineTotal: fixedLineTotalToAdd,
          },
        ];
      }

      return previous.map((item) =>
        item.id === product.id
          ? {
              ...item,
              quantity: item.quantity + quantityToAdd,
              lineTotal:
                item.lineTotal !== undefined ||
                fixedLineTotalToAdd !== undefined
                  ? (item.lineTotal ?? item.price * item.quantity) +
                    (fixedLineTotalToAdd ?? product.price * quantityToAdd)
                  : undefined,
            }
          : item,
      );
    });

    if (operationMessage) {
      setStatusMessage(operationMessage);
    }

    setPosPadInput("");
    setPendingMultiplier(null);
    setPendingAmountValue(null);
  };

  const addMiscAmountToCart = () => {
    if (!posPadInput.trim()) {
      setStatusMessage("أدخل مبلغ المنوعات من لوحة الأرقام أولاً.");
      return;
    }

    const miscAmount = parseNumberInput(posPadInput);
    if (miscAmount <= 0) {
      setStatusMessage("مبلغ المنوعات غير صالح.");
      return;
    }

    const miscItem: CartItem = {
      id: MISC_CART_ITEM_ID,
      name: MISC_CART_ITEM_NAME,
      unitType: "PIECE",
      quantity: 1,
      price: miscAmount,
      costPrice: 0,
    };

    setCart((previous) => [...previous, miscItem]);
    setPosPadInput("");
    setPendingMultiplier(null);
    setPendingAmountValue(null);
    setStatusMessage(`تمت إضافة منوعات بقيمة ${formatMoney(miscAmount)}.`);
  };

  const addIceCreamAmountToCart = () => {
    if (!posPadInput.trim()) {
      setStatusMessage("أدخل مبلغ البوظة من لوحة الأرقام أولاً.");
      return;
    }

    const iceCreamAmount = parseNumberInput(posPadInput);
    if (iceCreamAmount <= 0) {
      setStatusMessage("مبلغ البوظة غير صالح.");
      return;
    }

    const iceCreamItem: CartItem = {
      id: ICE_CREAM_CART_ITEM_ID,
      name: ICE_CREAM_CART_ITEM_NAME,
      unitType: "PIECE",
      quantity: 1,
      price: iceCreamAmount,
      costPrice: 0,
    };

    setCart((previous) => [...previous, iceCreamItem]);
    setPosPadInput("");
    setPendingMultiplier(null);
    setPendingAmountValue(null);
    setStatusMessage(`تمت إضافة بوظة بقيمة ${formatMoney(iceCreamAmount)}.`);
  };

  const addRentAmountToCart = () => {
    if (!posPadInput.trim()) {
      setStatusMessage("أدخل مبلغ الأجار من لوحة الأرقام أولاً.");
      return;
    }

    const rentAmount = parseNumberInput(posPadInput);
    if (rentAmount <= 0) {
      setStatusMessage("مبلغ الأجار غير صالح.");
      return;
    }

    const rentItem: CartItem = {
      id: RENT_CART_ITEM_ID,
      name: RENT_CART_ITEM_NAME,
      unitType: "PIECE",
      quantity: 1,
      price: rentAmount,
      costPrice: 0,
    };

    setCart((previous) => [...previous, rentItem]);
    setPosPadInput("");
    setPendingMultiplier(null);
    setPendingAmountValue(null);
    setStatusMessage(`تمت إضافة أجار بقيمة ${formatMoney(rentAmount)}.`);
  };

  return {
    addProductToCart, addMiscAmountToCart, addIceCreamAmountToCart, addRentAmountToCart, 
  };
}
