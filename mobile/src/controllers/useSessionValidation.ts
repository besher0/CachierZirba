import { useCallback } from "react";
import { ApiError, fetchMe } from "../services/api";
import { AuthSession } from "../types";
import { isLikelyNetworkError } from "../support/appSupport";

interface UseSessionValidationInput {
  setSession: React.Dispatch<React.SetStateAction<AuthSession | null>>;
  isOnline: boolean;
  setStatusMessage: React.Dispatch<React.SetStateAction<string>>;
  setSelectedStoreId: React.Dispatch<React.SetStateAction<string>>;
  authToken: string;
  logout: (message: string) => void;
}

export function useSessionValidation(input: UseSessionValidationInput) {
  const {
    setSession, isOnline, setStatusMessage, setSelectedStoreId, authToken, logout, 
  } = input;

  const validateSession = useCallback(async () => {
    if (!authToken || !isOnline) {
      return;
    }

    try {
      const authUser = await fetchMe(authToken);
      setSession((previous) => {
        if (!previous) {
          return previous;
        }

        const sameUser =
          previous.user.id === authUser.id &&
          previous.user.username === authUser.username &&
          previous.user.role === authUser.role &&
          previous.user.displayName === authUser.displayName &&
          previous.user.storeId === authUser.storeId;

        if (sameUser) {
          return previous;
        }

        return {
          ...previous,
          user: authUser,
        };
      });

      if (authUser.role === "CASHIER" && authUser.storeId) {
        setSelectedStoreId(authUser.storeId);
      }
    } catch (error: unknown) {
      if (error instanceof ApiError && error.status === 401) {
        logout("انتهت الجلسة، سجّل الدخول من جديد.");
        return;
      }

      if (!isLikelyNetworkError(error)) {
        setStatusMessage("تعذر التحقق من الجلسة الحالية.");
      }
    }
  }, [authToken, isOnline, logout]);

  return {
    validateSession, 
  };
}
