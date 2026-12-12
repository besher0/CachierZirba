import { useCallback, useMemo } from "react";
import { AppScreenKey, LocalProduct } from "../types";
import { type TodayPurchaseInvoiceRow, type TodayPurchasePaymentRow } from "./purchaseInvoiceHtml";
import { PurchaseRow, dateFromIsoOnly, normalizeProductKey, toIsoDateOnly } from "../support/appSupport";
import { PurchaseHistorySummaryRow, buildPurchaseInvoiceNoteKey, countInclusiveIsoDateDays } from "./controllerShared";

interface UsePurchaseReportsInput {
  setStatusMessage: React.Dispatch<React.SetStateAction<string>>;
  selectedStoreId: string;
  heavyReportScreen: AppScreenKey;
  setIsTodayPurchasesInvoiceOpen: React.Dispatch<React.SetStateAction<boolean>>;
  purchaseFilterProduct: string;
  purchaseFilterFrom: string;
  purchaseFilterTo: string;
  purchaseInvoiceDateInput: string;
  setPurchaseInvoiceDateInput: React.Dispatch<React.SetStateAction<string>>;
  activePurchaseInvoiceDate: string;
  setActivePurchaseInvoiceDate: React.Dispatch<React.SetStateAction<string>>;
  setPurchaseInvoiceNotesByKey: React.Dispatch<React.SetStateAction<Record<string, string>>>;
  purchaseInvoiceNotesByKey: Record<string, string>;
  setPurchaseInvoiceNoteInput: React.Dispatch<React.SetStateAction<string>>;
  purchaseInvoiceNoteInput: string;
  posProducts: LocalProduct[];
  todayDate: string;
  mergedPurchaseRows: PurchaseRow[];
}

export function usePurchaseReports(input: UsePurchaseReportsInput) {
  const {
    setStatusMessage, selectedStoreId, heavyReportScreen, setIsTodayPurchasesInvoiceOpen, 
    purchaseFilterProduct, purchaseFilterFrom, purchaseFilterTo, purchaseInvoiceDateInput, 
    setPurchaseInvoiceDateInput, activePurchaseInvoiceDate, setActivePurchaseInvoiceDate, 
    setPurchaseInvoiceNotesByKey, purchaseInvoiceNotesByKey, setPurchaseInvoiceNoteInput, 
    purchaseInvoiceNoteInput, posProducts, todayDate, mergedPurchaseRows, 
  } = input;

  const filteredPurchaseRows = useMemo(
    () => {
      if (heavyReportScreen !== "purchases") {
        return [];
      }

      return mergedPurchaseRows.filter((item) => {
        if (purchaseFilterFrom && item.purchaseDate < purchaseFilterFrom) {
          return false;
        }

        if (purchaseFilterTo && item.purchaseDate > purchaseFilterTo) {
          return false;
        }

        if (
          purchaseFilterProduct &&
          !item.productName
            .toLowerCase()
            .includes(purchaseFilterProduct.toLowerCase())
        ) {
          return false;
        }

        return true;
      });
    },
    [
      heavyReportScreen,
      mergedPurchaseRows,
      purchaseFilterFrom,
      purchaseFilterProduct,
      purchaseFilterTo,
    ],
  );

  const purchaseHistorySummaryRows = useMemo<PurchaseHistorySummaryRow[]>(() => {
    if (heavyReportScreen !== "purchases") {
      return [];
    }

    const orderIndexByProduct = new Map(
      posProducts.map((product, index) => [
        normalizeProductKey(product.name),
        index,
      ]),
    );
    const grouped = new Map<
      string,
      PurchaseHistorySummaryRow & {
        purchaseDates: Set<string>;
        sortIndex: number;
      }
    >();

    filteredPurchaseRows
      .filter((item) => item.purchaseKind !== "PAYMENT")
      .forEach((item) => {
        const productKey = normalizeProductKey(item.productName);
        const key = `${item.purchaseKind}:${productKey}`;
        const existing = grouped.get(key);

        if (existing) {
          existing.quantity += item.quantity;
          existing.totalCost += item.totalCost;
          existing.sellPrice += item.sellPrice;
          existing.synced = existing.synced && item.synced;
          existing.pendingCount += item.synced ? 0 : 1;
          existing.firstPurchaseDate =
            item.purchaseDate < existing.firstPurchaseDate
              ? item.purchaseDate
              : existing.firstPurchaseDate;
          existing.lastPurchaseDate =
            item.purchaseDate > existing.lastPurchaseDate
              ? item.purchaseDate
              : existing.lastPurchaseDate;
          existing.purchaseDates.add(item.purchaseDate);
          return;
        }

        grouped.set(key, {
          key,
          productName: item.productName,
          quantity: item.quantity,
          unitCost: item.unitCost,
          totalCost: item.totalCost,
          sellPrice: item.sellPrice,
          firstPurchaseDate: item.purchaseDate,
          lastPurchaseDate: item.purchaseDate,
          purchaseDatesCount: 1,
          synced: item.synced,
          pendingCount: item.synced ? 0 : 1,
          purchaseDates: new Set([item.purchaseDate]),
          sortIndex:
            orderIndexByProduct.get(productKey) ?? Number.MAX_SAFE_INTEGER,
          purchaseKind:
            item.purchaseKind === "STOCK_ONLY"
              ? "STOCK_ONLY"
              : item.purchaseKind === "TAWASI"
              ? "TAWASI"
              : "SUPPLY",
        });
      });

    return Array.from(grouped.values())
      .sort((a, b) => {
        if (a.sortIndex !== b.sortIndex) {
          return a.sortIndex - b.sortIndex;
        }
        return a.productName.localeCompare(b.productName, "ar");
      })
      .map(({ purchaseDates, sortIndex, ...row }) => {
        const quantity = Number(row.quantity.toFixed(3));
        const totalCost = Number(row.totalCost.toFixed(2));
        const periodFrom = purchaseFilterFrom || row.firstPurchaseDate;
        const periodTo = purchaseFilterTo || row.lastPurchaseDate;
        return {
          ...row,
          quantity,
          totalCost,
          unitCost:
            quantity > 0 ? Number((totalCost / quantity).toFixed(2)) : 0,
          sellPrice: Number(row.sellPrice.toFixed(2)),
          periodFrom,
          periodTo,
          periodDaysCount: countInclusiveIsoDateDays(periodFrom, periodTo),
          purchaseDatesCount: purchaseDates.size,
        };
      });
  }, [
    filteredPurchaseRows,
    heavyReportScreen,
    posProducts,
    purchaseFilterFrom,
    purchaseFilterTo,
  ]);

  const purchaseInvoiceRows = useMemo<TodayPurchaseInvoiceRow[]>(() => {
    if (heavyReportScreen !== "purchases") {
      return [];
    }

    const orderIndexByProduct = new Map(
      posProducts.map((product, index) => [
        normalizeProductKey(product.name),
        index,
      ]),
    );
    const grouped = new Map<
      string,
      TodayPurchaseInvoiceRow & { sortIndex: number }
    >();

    mergedPurchaseRows
      .filter(
        (item) =>
          item.purchaseDate === activePurchaseInvoiceDate &&
          (item.purchaseKind === "SUPPLY" || item.purchaseKind === "TAWASI"),
      )
      .forEach((item) => {
        const key =
          item.purchaseKind === "TAWASI"
            ? item.clientPurchaseId
            : normalizeProductKey(item.productName);
        const existing = grouped.get(key);
        const note = item.note?.trim();

        if (existing) {
          existing.quantity += item.quantity;
          existing.totalCost += item.totalCost;
          existing.synced = existing.synced && item.synced;
          existing.pendingCount += item.synced ? 0 : 1;
          if (note && !existing.notes.includes(note)) {
            existing.notes.push(note);
          }
          return;
        }

        grouped.set(key, {
          key,
          productName: item.productName,
          purchaseKind: item.purchaseKind === "TAWASI" ? "TAWASI" : "SUPPLY",
          quantity: item.quantity,
          unitCost: item.unitCost,
          totalCost: item.totalCost,
          sellPrice: item.sellPrice,
          notes: note ? [note] : [],
          synced: item.synced,
          pendingCount: item.synced ? 0 : 1,
          sortIndex: orderIndexByProduct.get(key) ?? Number.MAX_SAFE_INTEGER,
        });
      });

    return Array.from(grouped.values())
      .sort((a, b) => {
        if (a.sortIndex !== b.sortIndex) {
          return a.sortIndex - b.sortIndex;
        }
        return a.productName.localeCompare(b.productName, "ar");
      })
      .map(({ sortIndex, ...row }) => {
        const quantity = Number(row.quantity.toFixed(3));
        const totalCost = Number(row.totalCost.toFixed(2));
        return {
          ...row,
          quantity,
          totalCost,
          unitCost:
            quantity > 0 ? Number((totalCost / quantity).toFixed(2)) : 0,
        };
      });
  }, [
    activePurchaseInvoiceDate,
    heavyReportScreen,
    mergedPurchaseRows,
    posProducts,
  ]);

  const purchaseInvoicePaymentRows = useMemo<TodayPurchasePaymentRow[]>(
    () => {
      if (heavyReportScreen !== "purchases") {
        return [];
      }

      return mergedPurchaseRows
        .filter(
          (item) =>
            item.purchaseDate === activePurchaseInvoiceDate &&
            item.purchaseKind === "PAYMENT",
        )
        .map((item) => ({
          key: item.clientPurchaseId,
          amount: item.paymentAmount,
          note: item.note,
          synced: item.synced,
        }));
    },
    [activePurchaseInvoiceDate, heavyReportScreen, mergedPurchaseRows],
  );

  const purchaseInvoiceProductRows = useMemo(
    () =>
      purchaseInvoiceRows.filter(
        (item) => item.purchaseKind === "SUPPLY",
      ),
    [purchaseInvoiceRows],
  );

  const purchaseInvoiceTawasiRows = useMemo(
    () =>
      purchaseInvoiceRows.filter(
        (item) => item.purchaseKind === "TAWASI",
      ),
    [purchaseInvoiceRows],
  );

  const purchaseInvoiceTotal = useMemo(
    () =>
      Number(
        purchaseInvoiceRows
          .reduce((sum, item) => sum + item.totalCost, 0)
          .toFixed(2),
      ),
    [purchaseInvoiceRows],
  );

  const purchaseInvoicePaymentsTotal = useMemo(
    () =>
      Number(
        purchaseInvoicePaymentRows
          .reduce((sum, item) => sum + item.amount, 0)
          .toFixed(2),
      ),
    [purchaseInvoicePaymentRows],
  );

  const purchaseInvoiceBalance = useMemo(
    () =>
      Number(
        Math.max(
          purchaseInvoiceTotal - purchaseInvoicePaymentsTotal,
          0,
        ).toFixed(2),
      ),
    [purchaseInvoicePaymentsTotal, purchaseInvoiceTotal],
  );

  const updatePurchaseInvoiceNoteInput = useCallback(
    (value: string) => {
      setPurchaseInvoiceNoteInput(value);

      if (!selectedStoreId || !activePurchaseInvoiceDate) {
        return;
      }

      const key = buildPurchaseInvoiceNoteKey(
        selectedStoreId,
        activePurchaseInvoiceDate,
      );
      setPurchaseInvoiceNotesByKey((previous) => {
        const next = { ...previous };
        const trimmed = value.trim();
        if (trimmed.length === 0) {
          delete next[key];
        } else {
          next[key] = value;
        }
        return next;
      });
    },
    [activePurchaseInvoiceDate, selectedStoreId],
  );

  const openSelectedPurchasesInvoice = useCallback(
    (dateOverride?: string) => {
      if (!selectedStoreId) {
        setStatusMessage("اختر الفرع أولاً.");
        return;
      }

      const requestedDate = (dateOverride ?? purchaseInvoiceDateInput).trim();
      if (
        !/^\d{4}-\d{2}-\d{2}$/.test(requestedDate) ||
        toIsoDateOnly(dateFromIsoOnly(requestedDate)) !== requestedDate
      ) {
        setStatusMessage("أدخل تاريخ الفاتورة بصيغة YYYY-MM-DD.");
        return;
      }

      const hasInvoiceRows = mergedPurchaseRows.some(
        (item) =>
          item.purchaseDate === requestedDate &&
          item.purchaseKind !== "STOCK_ONLY",
      );
      if (!hasInvoiceRows) {
        setStatusMessage("لا توجد توريدات قابلة للفوترة لهذا التاريخ.");
        return;
      }

      setActivePurchaseInvoiceDate(requestedDate);
      setPurchaseInvoiceDateInput(requestedDate);
      setPurchaseInvoiceNoteInput(
        purchaseInvoiceNotesByKey[
          buildPurchaseInvoiceNoteKey(selectedStoreId, requestedDate)
        ] ?? "",
      );
      setIsTodayPurchasesInvoiceOpen(true);
    },
    [
      mergedPurchaseRows,
      purchaseInvoiceDateInput,
      purchaseInvoiceNotesByKey,
      selectedStoreId,
    ],
  );

  const openTodayPurchasesInvoice = useCallback(() => {
    openSelectedPurchasesInvoice(todayDate);
  }, [openSelectedPurchasesInvoice, todayDate]);

  const closeTodayPurchasesInvoice = useCallback(() => {
    setIsTodayPurchasesInvoiceOpen(false);
  }, []);

  const activePurchaseInvoiceTitle = useMemo(
    () =>
      activePurchaseInvoiceDate === todayDate
        ? "فاتورة توريدات اليوم"
        : `فاتورة توريدات ${activePurchaseInvoiceDate}`,
    [activePurchaseInvoiceDate, todayDate],
  );

  const activePurchaseInvoiceNote = purchaseInvoiceNoteInput.trim();

  return {
    filteredPurchaseRows, purchaseHistorySummaryRows, purchaseInvoiceRows, purchaseInvoicePaymentRows, 
    purchaseInvoiceProductRows, purchaseInvoiceTawasiRows, purchaseInvoiceTotal, 
    purchaseInvoicePaymentsTotal, purchaseInvoiceBalance, updatePurchaseInvoiceNoteInput, 
    openSelectedPurchasesInvoice, openTodayPurchasesInvoice, closeTodayPurchasesInvoice, 
    activePurchaseInvoiceTitle, activePurchaseInvoiceNote, 
  };
}
