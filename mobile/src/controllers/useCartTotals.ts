import { useMemo } from "react";
import { CartItem } from "../types";
import { parseNumberInput } from "../support/appSupport";

interface UseCartTotalsInput {
  cart: CartItem[];
  discountInput: string;
  pendingAmountValue: number | null;
}

export function useCartTotals(input: UseCartTotalsInput) {
  const {
    cart, discountInput, pendingAmountValue, 
  } = input;

  const subtotal = useMemo(
    () =>
      cart.reduce(
        (sum, item) => sum + (item.lineTotal ?? item.price * item.quantity),
        0,
      ),
    [cart],
  );

  const total = useMemo(() => {
    const discountValue = parseNumberInput(discountInput);
    return Math.max(subtotal - discountValue, 0);
  }, [discountInput, subtotal]);

  const padAmountPreview = useMemo(() => {
    if (pendingAmountValue && pendingAmountValue > 0) {
      return pendingAmountValue;
    }
    return null;
  }, [pendingAmountValue]);

  return {
    subtotal, total, padAmountPreview, 
  };
}
