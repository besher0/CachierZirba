import { normalizeNumericInputText } from "../support/appSupport";

interface UseSettlementInputActionsInput {
  setCashBoxInput: React.Dispatch<React.SetStateAction<string>>;
  setSharesInput: React.Dispatch<React.SetStateAction<string>>;
}

export function useSettlementInputActions(input: UseSettlementInputActionsInput) {
  const {
    setCashBoxInput, setSharesInput, 
  } = input;

  const updateCashBoxInput = (value: string) => {
    const normalized = normalizeNumericInputText(value);
    if (normalized && !/^\d*\.?\d*$/.test(normalized)) {
      return;
    }
    setCashBoxInput(normalized);
  };

  const updateSharesInput = (value: string) => {
    const normalized = normalizeNumericInputText(value);
    if (normalized && !/^\d*\.?\d*$/.test(normalized)) {
      return;
    }
    setSharesInput(normalized);
  };

  return {
    updateCashBoxInput, updateSharesInput, 
  };
}
