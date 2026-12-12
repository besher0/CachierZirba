import { useCallback, useEffect, useMemo } from "react";
import { fetchOrders } from "../services/api";
import { ApiOrder, AppScreenKey, LocalProduct } from "../types";
import { removeConfirmedOrders } from "./orderDeletionSync";
import { OrderHistoryRow, ProductSalesSummaryRow, normalizeProductKey } from "../support/appSupport";
import { ORDER_REFRESH_LIMIT, fetchAllListPages, toBusinessDateFromTimestamp } from "./controllerShared";

interface UseSalesReportRowsInput {
  activeScreen: AppScreenKey;
  isOnline: boolean;
  setStatusMessage: React.Dispatch<React.SetStateAction<string>>;
  selectedStoreId: string;
  heavyReportScreen: AppScreenKey;
  setRemoteOrders: React.Dispatch<React.SetStateAction<ApiOrder[]>>;
  deletedOrderKeysRef: React.RefObject<ReadonlySet<string>>;
  purchaseFilterProduct: string;
  purchaseFilterFrom: string;
  purchaseFilterTo: string;
  authToken: string;
  compareProductDisplayRows: (a: { productId?: string; name?: string; productName?: string; }, b: { productId?: string; name?: string; productName?: string; }) => number;
  productByNormalizedName: Map<string, LocalProduct>;
  allMergedOrderRows: OrderHistoryRow[];
}

export function useSalesReportRows(input: UseSalesReportRowsInput) {
  const {
    activeScreen, isOnline, setStatusMessage, selectedStoreId, heavyReportScreen, setRemoteOrders, 
    deletedOrderKeysRef, purchaseFilterProduct, purchaseFilterFrom, purchaseFilterTo, authToken, 
    compareProductDisplayRows, productByNormalizedName, allMergedOrderRows, 
  } = input;

  const buildProductSalesSummaryRowsForOrders = useCallback(
    (sourceOrders: OrderHistoryRow[]): ProductSalesSummaryRow[] => {
      const byProduct = new Map<string, ProductSalesSummaryRow>();

      sourceOrders.forEach((order) => {
        order.items.forEach((item) => {
          const key = normalizeProductKey(item.productName);
          const fromCatalog = productByNormalizedName.get(key);
          const base = byProduct.get(key) ?? {
            productId: fromCatalog?.id ?? key,
            name: item.productName,
            unitType: fromCatalog?.unitType ?? "PIECE",
            soldQty: 0,
            refundedQty: 0,
            netQty: 0,
            netAmount: 0,
          };

          if (order.status === "REFUNDED") {
            base.refundedQty += item.quantity;
            base.netQty -= item.quantity;
            base.netAmount -= item.lineTotal;
          } else {
            base.soldQty += item.quantity;
            base.netQty += item.quantity;
            base.netAmount += item.lineTotal;
          }

          byProduct.set(key, base);
        });
      });

      return Array.from(byProduct.values())
        .map((item) => ({
          ...item,
          soldQty: Number(item.soldQty.toFixed(3)),
          refundedQty: Number(item.refundedQty.toFixed(3)),
          netQty: Number(item.netQty.toFixed(3)),
          netAmount: Number(item.netAmount.toFixed(2)),
        }))
        .sort(compareProductDisplayRows);
    },
    [compareProductDisplayRows, productByNormalizedName],
  );

  const purchaseProductSalesSummaryRows = useMemo<ProductSalesSummaryRow[]>(
    () => {
      if (heavyReportScreen !== "purchases") {
        return [];
      }

      const filteredOrders = allMergedOrderRows.filter((order) => {
        const orderDate = toBusinessDateFromTimestamp(order.orderedAt);

        if (purchaseFilterFrom && orderDate < purchaseFilterFrom) {
          return false;
        }

        if (purchaseFilterTo && orderDate > purchaseFilterTo) {
          return false;
        }

        return true;
      });

      const rows = buildProductSalesSummaryRowsForOrders(filteredOrders);
      if (!purchaseFilterProduct) {
        return rows;
      }

      const normalizedProductFilter = purchaseFilterProduct.toLowerCase();
      return rows.filter((row) =>
        row.name.toLowerCase().includes(normalizedProductFilter),
      );
    },
    [
      allMergedOrderRows,
      buildProductSalesSummaryRowsForOrders,
      heavyReportScreen,
      purchaseFilterFrom,
      purchaseFilterProduct,
      purchaseFilterTo,
    ],
  );

  useEffect(() => {
    if (
      activeScreen !== "purchases" ||
      heavyReportScreen !== "purchases" ||
      !authToken ||
      !selectedStoreId ||
      !isOnline ||
      !purchaseFilterFrom ||
      !purchaseFilterTo
    ) {
      return;
    }

    if (purchaseFilterFrom > purchaseFilterTo) {
      return;
    }

    let cancelled = false;

    void (async () => {
      try {
        const data = await fetchAllListPages(
          (offset) =>
            fetchOrders(authToken, {
              storeId: selectedStoreId,
              from: purchaseFilterFrom || undefined,
              to: purchaseFilterTo || undefined,
              limit: ORDER_REFRESH_LIMIT,
              offset,
            }),
          ORDER_REFRESH_LIMIT,
        );

        if (cancelled) {
          return;
        }

        setRemoteOrders((previous) => {
          const rows = new Map(previous.map((item) => [item.clientOrderId, item]));
          data.forEach((item) => rows.set(item.clientOrderId, item));
          return removeConfirmedOrders(Array.from(rows.values()), deletedOrderKeysRef.current);
        });
      } catch {
        if (!cancelled) {
          setStatusMessage("تعذر تحديث كمية المبيع ضمن فترة المشتريات المحددة.");
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [
    activeScreen,
    authToken,
    heavyReportScreen,
    isOnline,
    purchaseFilterFrom,
    purchaseFilterTo,
    selectedStoreId,
  ]);

  return {
    buildProductSalesSummaryRowsForOrders, purchaseProductSalesSummaryRows, 
  };
}
