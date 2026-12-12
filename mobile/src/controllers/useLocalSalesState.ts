import { useState } from "react";
import { AppScreenKey, CartItem, LocalDailySettlement, LocalExpense, LocalInventoryAdjustment, LocalInventoryDestruction, LocalOrder, LocalPurchase, Store, SyncJob } from "../types";

interface UseLocalSalesStateInput {
  activeScreen: AppScreenKey;
  activeScreenRef: React.RefObject<AppScreenKey>;
}

export function useLocalSalesState(input: UseLocalSalesStateInput) {
  const {
    activeScreen, activeScreenRef, 
  } = input;

  const [stores, setStores] = useState<Store[]>([]);
  const [selectedStoreId, setSelectedStoreId] = useState("");

  const [orders, setOrders] = useState<LocalOrder[]>([]);
  const [reportOrders, setReportOrders] = useState<LocalOrder[]>([]);
  const [heavyReportScreen, setHeavyReportScreen] =
    useState<AppScreenKey>("pos");
  const [dailySettlements, setDailySettlements] = useState<
    LocalDailySettlement[]
  >([]);
  const [expenses, setExpenses] = useState<LocalExpense[]>([]);
  const [purchases, setPurchases] = useState<LocalPurchase[]>([]);
  const [inventoryAdjustments, setInventoryAdjustments] = useState<
    LocalInventoryAdjustment[]
  >([]);
  const [inventoryDestructions, setInventoryDestructions] = useState<
    LocalInventoryDestruction[]
  >([]);
  const [queue, setQueue] = useState<SyncJob[]>([]);

  activeScreenRef.current = activeScreen;

  const [cart, setCart] = useState<CartItem[]>([]);
  const [discountInput, setDiscountInput] = useState("0");
  const [posPadInput, setPosPadInput] = useState("");
  const [pendingMultiplier, setPendingMultiplier] = useState<number | null>(
    null,
  );
  const [pendingAmountValue, setPendingAmountValue] = useState<number | null>(
    null,
  );
  const [cashCarryByStore, setCashCarryByStore] = useState<
    Record<string, number>
  >({});
  const [isRefundMode, setIsRefundMode] = useState(false);
  const [isPosProductReordering, setIsPosProductReordering] = useState(false);
  const [activePosProductKey, setActivePosProductKey] = useState<string | null>(
    null,
  );

  const [cashBoxInput, setCashBoxInput] = useState("");
  const [sharesInput, setSharesInput] = useState("");
  const [actualRemainingInput, setActualRemainingInput] = useState("");
  const [settlementNoteInput, setSettlementNoteInput] = useState("");

  return {
    stores, setStores, selectedStoreId, setSelectedStoreId, orders, setOrders, reportOrders, 
    setReportOrders, setHeavyReportScreen, heavyReportScreen, dailySettlements, setDailySettlements, 
    expenses, setExpenses, purchases, setPurchases, inventoryAdjustments, setInventoryAdjustments, 
    inventoryDestructions, setInventoryDestructions, queue, setQueue, cart, setCart, discountInput, 
    setDiscountInput, setPosPadInput, posPadInput, setPendingMultiplier, pendingMultiplier, 
    pendingAmountValue, setPendingAmountValue, cashCarryByStore, setCashCarryByStore, setIsRefundMode, 
    isRefundMode, isPosProductReordering, setIsPosProductReordering, activePosProductKey, 
    setActivePosProductKey, cashBoxInput, setCashBoxInput, sharesInput, setSharesInput, 
    actualRemainingInput, setActualRemainingInput, setSettlementNoteInput, settlementNoteInput, 
  };
}
