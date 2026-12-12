import { useCallback } from "react";
import { ApiError, postCashboxWithdrawal } from "../services/api";
import { ApiCashboxWithdrawal, CreateCashboxWithdrawalPayload } from "../types";
import { formatMoney, normalizeNumericInputText, parseNumberInput } from "../support/appSupport";

interface UseAdminCashboxActionsInput {
  isOnline: boolean;
  setStatusMessage: React.Dispatch<React.SetStateAction<string>>;
  setAdminCashboxWithdrawals: React.Dispatch<React.SetStateAction<ApiCashboxWithdrawal[]>>;
  setAdminCashboxWithdrawalAmountInput: React.Dispatch<React.SetStateAction<string>>;
  adminCashboxWithdrawalAmountInput: string;
  adminCashboxWithdrawalNoteInput: string;
  setAdminCashboxWithdrawalNoteInput: React.Dispatch<React.SetStateAction<string>>;
  authToken: string;
  isAdmin: boolean;
  selectedAdminCashboxRemainingAmount: number;
  handleApiFailure: (error: unknown, fallbackMessage: string) => void;
  refreshDashboardData: () => Promise<boolean | undefined>;
}

export function useAdminCashboxActions(input: UseAdminCashboxActionsInput) {
  const {
    isOnline, setStatusMessage, setAdminCashboxWithdrawals, setAdminCashboxWithdrawalAmountInput, 
    adminCashboxWithdrawalAmountInput, adminCashboxWithdrawalNoteInput, 
    setAdminCashboxWithdrawalNoteInput, authToken, isAdmin, selectedAdminCashboxRemainingAmount, 
    handleApiFailure, refreshDashboardData, 
  } = input;

  const updateAdminCashboxWithdrawalAmountInput = (value: string) => {
    const normalized = normalizeNumericInputText(value);
    if (normalized && !/^\d*\.?\d*$/.test(normalized)) {
      return;
    }
    setAdminCashboxWithdrawalAmountInput(normalized);
  };

  const submitAdminCashboxWithdrawal = useCallback(async () => {
    if (!isAdmin || !authToken) {
      setStatusMessage("هذه العملية متاحة للإدارة فقط.");
      return;
    }

    if (!isOnline) {
      setStatusMessage("يجب توفر اتصال بالسيرفر لتسجيل سحب من الصندوق.");
      return;
    }

    const amount = Number(
      parseNumberInput(adminCashboxWithdrawalAmountInput).toFixed(2),
    );
    if (amount <= 0) {
      setStatusMessage("أدخل مبلغ سحب صحيح.");
      return;
    }

    if (amount > selectedAdminCashboxRemainingAmount) {
      setStatusMessage(
        `مبلغ السحب أكبر من المتبقي الفعلي: ${formatMoney(selectedAdminCashboxRemainingAmount)}.`,
      );
      return;
    }

    const payload: CreateCashboxWithdrawalPayload = {
      storeId: undefined,
      amount,
      note: adminCashboxWithdrawalNoteInput.trim() || undefined,
      withdrawnAt: new Date().toISOString(),
    };

    try {
      const withdrawal = await postCashboxWithdrawal(authToken, payload);
      setAdminCashboxWithdrawalAmountInput("");
      setAdminCashboxWithdrawalNoteInput("");
      await refreshDashboardData();
      setAdminCashboxWithdrawals((previous) =>
        [withdrawal, ...previous.filter((item) => item.id !== withdrawal.id)].sort(
          (a, b) => (b.withdrawnAt ?? "").localeCompare(a.withdrawnAt ?? ""),
        ),
      );
      setStatusMessage(
        `تم تسجيل سحب ${formatMoney(amount)} من الصندوق العام.`,
      );
    } catch (error: unknown) {
      if (error instanceof ApiError && error.status === 400) {
        setStatusMessage("تعذر تسجيل السحب: المبلغ أكبر من رصيد الصندوق المتاح.");
        return;
      }

      handleApiFailure(error, "تعذر تسجيل سحب الصندوق حالياً.");
    }
  }, [
    adminCashboxWithdrawalAmountInput,
    adminCashboxWithdrawalNoteInput,
    authToken,
    handleApiFailure,
    isAdmin,
    isOnline,
    refreshDashboardData,
    selectedAdminCashboxRemainingAmount,
  ]);

  return {
    updateAdminCashboxWithdrawalAmountInput, submitAdminCashboxWithdrawal, 
  };
}
