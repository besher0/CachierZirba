import { useRef, useState } from "react";
import { Animated } from "react-native";
import { addDays, toIsoDateOnly } from "../support/appSupport";
import { ADMIN_DASHBOARD_ALL_STORES, DEFAULT_ADMIN_PRODUCT_SALES_LOOKBACK_DAYS } from "./controllerShared";

export function useAdminNavigationState() {
  const [adminFromDateInput, setAdminFromDateInput] = useState("");
  const [adminToDateInput, setAdminToDateInput] = useState("");
  const [adminDashboardStoreId, setAdminDashboardStoreId] = useState(
    ADMIN_DASHBOARD_ALL_STORES,
  );
  const [
    adminCashboxWithdrawalAmountInput,
    setAdminCashboxWithdrawalAmountInput,
  ] = useState("");
  const [adminCashboxWithdrawalNoteInput, setAdminCashboxWithdrawalNoteInput] =
    useState("");
  const [adminDatePickerTarget, setAdminDatePickerTarget] = useState<
    "from" | "to" | null
  >(null);
  const [adminDatePickerValue, setAdminDatePickerValue] = useState(new Date());
  const [adminProductSalesFromInput, setAdminProductSalesFromInput] =
    useState(() =>
      toIsoDateOnly(
        addDays(new Date(), -DEFAULT_ADMIN_PRODUCT_SALES_LOOKBACK_DAYS),
      ),
    );
  const [adminProductSalesToInput, setAdminProductSalesToInput] = useState(() =>
    toIsoDateOnly(new Date()),
  );
  const [
    selectedAdminProductSalesProductId,
    setSelectedAdminProductSalesProductId,
  ] = useState("");
  const [
    adminProductSalesDatePickerTarget,
    setAdminProductSalesDatePickerTarget,
  ] = useState<"from" | "to" | null>(null);
  const [
    adminProductSalesDatePickerValue,
    setAdminProductSalesDatePickerValue,
  ] = useState(new Date());
  const [purchaseDatePickerTarget, setPurchaseDatePickerTarget] = useState<
    "from" | "to" | null
  >(null);
  const [purchaseDatePickerValue, setPurchaseDatePickerValue] =
    useState(new Date());
  const [isMobileNavOpen, setIsMobileNavOpen] = useState(false);
  const [isMobileNavVisible, setIsMobileNavVisible] = useState(false);
  const mobileNavTranslateX = useRef(new Animated.Value(420)).current;
  const mobileNavBackdropOpacity = useRef(new Animated.Value(0)).current;

  return {
    adminFromDateInput, setAdminFromDateInput, adminToDateInput, setAdminToDateInput, 
    adminDashboardStoreId, setAdminDashboardStoreId, setAdminCashboxWithdrawalAmountInput, 
    adminCashboxWithdrawalAmountInput, adminCashboxWithdrawalNoteInput, 
    setAdminCashboxWithdrawalNoteInput, setAdminDatePickerTarget, adminDatePickerTarget, 
    setAdminDatePickerValue, adminDatePickerValue, adminProductSalesFromInput, 
    setAdminProductSalesFromInput, adminProductSalesToInput, setAdminProductSalesToInput, 
    selectedAdminProductSalesProductId, setSelectedAdminProductSalesProductId, 
    setAdminProductSalesDatePickerTarget, adminProductSalesDatePickerTarget, 
    setAdminProductSalesDatePickerValue, adminProductSalesDatePickerValue, setPurchaseDatePickerTarget, 
    purchaseDatePickerTarget, setPurchaseDatePickerValue, purchaseDatePickerValue, setIsMobileNavOpen, 
    isMobileNavOpen, isMobileNavVisible, setIsMobileNavVisible, mobileNavTranslateX, 
    mobileNavBackdropOpacity, 
  };
}
