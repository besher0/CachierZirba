import { DateTimePickerEvent } from "@react-native-community/datetimepicker";
import { useCallback, useMemo } from "react";
import { Platform } from "react-native";
import { ApiProductSalesSummaryRow } from "../types";
import { dateFromIsoOnly, toIsoDateOnly } from "../support/appSupport";

interface UseDateFiltersInput {
  setStatusMessage: React.Dispatch<React.SetStateAction<string>>;
  setAdminProductSalesRows: React.Dispatch<React.SetStateAction<ApiProductSalesSummaryRow[]>>;
  setPurchaseFilterFrom: React.Dispatch<React.SetStateAction<string>>;
  purchaseFilterFrom: string;
  setPurchaseFilterTo: React.Dispatch<React.SetStateAction<string>>;
  purchaseFilterTo: string;
  setAdminFromDateInput: React.Dispatch<React.SetStateAction<string>>;
  adminFromDateInput: string;
  setAdminToDateInput: React.Dispatch<React.SetStateAction<string>>;
  adminToDateInput: string;
  setAdminDatePickerTarget: React.Dispatch<React.SetStateAction<"to" | "from" | null>>;
  adminDatePickerTarget: "to" | "from" | null;
  setAdminDatePickerValue: React.Dispatch<React.SetStateAction<Date>>;
  adminDatePickerValue: Date;
  setAdminProductSalesFromInput: React.Dispatch<React.SetStateAction<string>>;
  adminProductSalesFromInput: string;
  setAdminProductSalesToInput: React.Dispatch<React.SetStateAction<string>>;
  adminProductSalesToInput: string;
  setAdminProductSalesDatePickerTarget: React.Dispatch<React.SetStateAction<"to" | "from" | null>>;
  adminProductSalesDatePickerTarget: "to" | "from" | null;
  setAdminProductSalesDatePickerValue: React.Dispatch<React.SetStateAction<Date>>;
  adminProductSalesDatePickerValue: Date;
  setPurchaseDatePickerTarget: React.Dispatch<React.SetStateAction<"to" | "from" | null>>;
  purchaseDatePickerTarget: "to" | "from" | null;
  setPurchaseDatePickerValue: React.Dispatch<React.SetStateAction<Date>>;
  purchaseDatePickerValue: Date;
}

export function useDateFilters(input: UseDateFiltersInput) {
  const {
    setStatusMessage, setAdminProductSalesRows, setPurchaseFilterFrom, purchaseFilterFrom, 
    setPurchaseFilterTo, purchaseFilterTo, setAdminFromDateInput, adminFromDateInput, 
    setAdminToDateInput, adminToDateInput, setAdminDatePickerTarget, adminDatePickerTarget, 
    setAdminDatePickerValue, adminDatePickerValue, setAdminProductSalesFromInput, 
    adminProductSalesFromInput, setAdminProductSalesToInput, adminProductSalesToInput, 
    setAdminProductSalesDatePickerTarget, adminProductSalesDatePickerTarget, 
    setAdminProductSalesDatePickerValue, adminProductSalesDatePickerValue, setPurchaseDatePickerTarget, 
    purchaseDatePickerTarget, setPurchaseDatePickerValue, purchaseDatePickerValue, 
  } = input;

  const applyAdminDateSelection = useCallback(
    (target: "from" | "to", selectedDate: Date) => {
      const isoDate = toIsoDateOnly(selectedDate);
      if (target === "from") {
        setAdminFromDateInput(isoDate);
        return;
      }
      setAdminToDateInput(isoDate);
    },
    [],
  );

  const openAdminDatePicker = useCallback(
    (target: "from" | "to") => {
      const source = target === "from" ? adminFromDateInput : adminToDateInput;
      const isIsoDateOnly = /^\d{4}-\d{2}-\d{2}$/.test(source);
      setAdminDatePickerValue(
        isIsoDateOnly ? dateFromIsoOnly(source) : new Date(),
      );
      setAdminDatePickerTarget(target);
    },
    [adminFromDateInput, adminToDateInput],
  );

  const clearAdminDateFilters = useCallback(() => {
    setAdminFromDateInput("");
    setAdminToDateInput("");
    setStatusMessage("تم مسح فلتر التاريخ من لوحة التسوية.");
  }, []);

  const closeAdminDatePicker = useCallback(() => {
    setAdminDatePickerTarget(null);
  }, []);

  const confirmAdminDatePicker = useCallback(() => {
    if (!adminDatePickerTarget) {
      return;
    }

    applyAdminDateSelection(adminDatePickerTarget, adminDatePickerValue);
    closeAdminDatePicker();
  }, [
    adminDatePickerTarget,
    adminDatePickerValue,
    applyAdminDateSelection,
    closeAdminDatePicker,
  ]);

  const onAdminDatePickerChange = useCallback(
    (event: DateTimePickerEvent, selectedDate?: Date) => {
      if (Platform.OS === "android") {
        const target = adminDatePickerTarget;
        closeAdminDatePicker();

        if (event.type === "set" && selectedDate && target) {
          applyAdminDateSelection(target, selectedDate);
        }
        return;
      }

      if (selectedDate) {
        setAdminDatePickerValue(selectedDate);
      }
    },
    [adminDatePickerTarget, applyAdminDateSelection, closeAdminDatePicker],
  );

  const applyAdminProductSalesDateSelection = useCallback(
    (target: "from" | "to", selectedDate: Date) => {
      const isoDate = toIsoDateOnly(selectedDate);
      if (target === "from") {
        setAdminProductSalesFromInput(isoDate);
        return;
      }
      setAdminProductSalesToInput(isoDate);
    },
    [],
  );

  const openAdminProductSalesDatePicker = useCallback(
    (target: "from" | "to") => {
      const source =
        target === "from"
          ? adminProductSalesFromInput
          : adminProductSalesToInput;
      const isIsoDateOnly = /^\d{4}-\d{2}-\d{2}$/.test(source);
      setAdminProductSalesDatePickerValue(
        isIsoDateOnly ? dateFromIsoOnly(source) : new Date(),
      );
      setAdminProductSalesDatePickerTarget(target);
    },
    [adminProductSalesFromInput, adminProductSalesToInput],
  );

  const clearAdminProductSalesDateFilters = useCallback(() => {
    setAdminProductSalesFromInput("");
    setAdminProductSalesToInput("");
    setAdminProductSalesRows([]);
    setStatusMessage("تم مسح فلتر تاريخ جرد المنتج.");
  }, []);

  const closeAdminProductSalesDatePicker = useCallback(() => {
    setAdminProductSalesDatePickerTarget(null);
  }, []);

  const confirmAdminProductSalesDatePicker = useCallback(() => {
    if (!adminProductSalesDatePickerTarget) {
      return;
    }

    applyAdminProductSalesDateSelection(
      adminProductSalesDatePickerTarget,
      adminProductSalesDatePickerValue,
    );
    closeAdminProductSalesDatePicker();
  }, [
    adminProductSalesDatePickerTarget,
    adminProductSalesDatePickerValue,
    applyAdminProductSalesDateSelection,
    closeAdminProductSalesDatePicker,
  ]);

  const onAdminProductSalesDatePickerChange = useCallback(
    (event: DateTimePickerEvent, selectedDate?: Date) => {
      if (Platform.OS === "android") {
        const target = adminProductSalesDatePickerTarget;
        closeAdminProductSalesDatePicker();

        if (event.type === "set" && selectedDate && target) {
          applyAdminProductSalesDateSelection(target, selectedDate);
        }
        return;
      }

      if (selectedDate) {
        setAdminProductSalesDatePickerValue(selectedDate);
      }
    },
    [
      adminProductSalesDatePickerTarget,
      applyAdminProductSalesDateSelection,
      closeAdminProductSalesDatePicker,
    ],
  );

  const applyPurchaseDateSelection = useCallback(
    (target: "from" | "to", selectedDate: Date) => {
      const isoDate = toIsoDateOnly(selectedDate);
      if (target === "from") {
        setPurchaseFilterFrom(isoDate);
        return;
      }
      setPurchaseFilterTo(isoDate);
    },
    [],
  );

  const openPurchaseDatePicker = useCallback(
    (target: "from" | "to") => {
      const source = target === "from" ? purchaseFilterFrom : purchaseFilterTo;
      const isIsoDateOnly = /^\d{4}-\d{2}-\d{2}$/.test(source);
      setPurchaseDatePickerValue(
        isIsoDateOnly ? dateFromIsoOnly(source) : new Date(),
      );
      setPurchaseDatePickerTarget(target);
    },
    [purchaseFilterFrom, purchaseFilterTo],
  );

  const clearPurchaseDateFilters = useCallback(() => {
    setPurchaseFilterFrom("");
    setPurchaseFilterTo("");
    setStatusMessage("تم مسح فلتر تاريخ المشتريات.");
  }, []);

  const closePurchaseDatePicker = useCallback(() => {
    setPurchaseDatePickerTarget(null);
  }, []);

  const confirmPurchaseDatePicker = useCallback(() => {
    if (!purchaseDatePickerTarget) {
      return;
    }

    applyPurchaseDateSelection(
      purchaseDatePickerTarget,
      purchaseDatePickerValue,
    );
    closePurchaseDatePicker();
  }, [
    applyPurchaseDateSelection,
    closePurchaseDatePicker,
    purchaseDatePickerTarget,
    purchaseDatePickerValue,
  ]);

  const onPurchaseDatePickerChange = useCallback(
    (event: DateTimePickerEvent, selectedDate?: Date) => {
      if (Platform.OS === "android") {
        const target = purchaseDatePickerTarget;
        closePurchaseDatePicker();

        if (event.type === "set" && selectedDate && target) {
          applyPurchaseDateSelection(target, selectedDate);
        }
        return;
      }

      if (selectedDate) {
        setPurchaseDatePickerValue(selectedDate);
      }
    },
    [
      applyPurchaseDateSelection,
      closePurchaseDatePicker,
      purchaseDatePickerTarget,
    ],
  );

  const purchaseDatePickerInputValue = useMemo(
    () => toIsoDateOnly(purchaseDatePickerValue),
    [purchaseDatePickerValue],
  );

  const updatePurchaseDatePickerInputValue = useCallback((value: string) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
      return;
    }

    setPurchaseDatePickerValue(dateFromIsoOnly(value));
  }, []);

  return {
    openAdminDatePicker, clearAdminDateFilters, closeAdminDatePicker, confirmAdminDatePicker, 
    onAdminDatePickerChange, openAdminProductSalesDatePicker, clearAdminProductSalesDateFilters, 
    closeAdminProductSalesDatePicker, confirmAdminProductSalesDatePicker, 
    onAdminProductSalesDatePickerChange, openPurchaseDatePicker, clearPurchaseDateFilters, 
    closePurchaseDatePicker, confirmPurchaseDatePicker, onPurchaseDatePickerChange, 
    purchaseDatePickerInputValue, updatePurchaseDatePickerInputValue, 
  };
}
