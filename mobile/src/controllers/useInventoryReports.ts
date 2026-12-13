import { useMemo } from "react";
import { ApiInventoryAdjustment, ApiInventoryDestruction, ApiInventoryStockRow, LocalInventoryAdjustment, LocalInventoryDestruction, LocalProduct } from "../types";
import { toIsoDateOnlyInTimeZone } from "../utils/businessDate";
import { buildOfflineInventory } from "./offlineInventory";
import { OrderHistoryRow, ProductSupplyRow, PurchaseRow, normalizeIsoTimestamp, normalizeProductKey, parseNumberInput } from "../support/appSupport";
import { toBusinessDateFromTimestamp } from "./controllerShared";

interface UseInventoryReportsInput {
  isOnline: boolean;
  selectedStoreId: string;
  remoteInventoryStockRows: ApiInventoryStockRow[];
  todaySupplyInputs: Record<string, string>;
  posProducts: LocalProduct[];
  productByNormalizedName: Map<string, LocalProduct>;
  productByClientProductId: Map<string, LocalProduct>;
  todayDate: string;
  shouldComputePurchaseReports: boolean;
  shouldComputeSettlementReports: boolean;
  allMergedOrderRows: OrderHistoryRow[];
  mergedPurchaseRows: PurchaseRow[];
  latestInventoryAdjustmentByProduct: Map<string, ApiInventoryAdjustment | LocalInventoryAdjustment>;
  mergedInventoryDestructions: (ApiInventoryDestruction | LocalInventoryDestruction)[];
  isInCurrentSettlementCycle: (recordDate: string, occurredAt: string) => boolean;
}

export function useInventoryReports(input: UseInventoryReportsInput) {
  const {
    isOnline, selectedStoreId, remoteInventoryStockRows, todaySupplyInputs, posProducts, 
    productByNormalizedName, productByClientProductId, todayDate, shouldComputePurchaseReports, 
    shouldComputeSettlementReports, allMergedOrderRows, mergedPurchaseRows, 
    latestInventoryAdjustmentByProduct, mergedInventoryDestructions, isInCurrentSettlementCycle, 
  } = input;

  const productSupplyBaseRows = useMemo<
    Array<Omit<ProductSupplyRow, "receivedToday">>
  >(() => {
    if (!shouldComputePurchaseReports) {
      return [];
    }

    const stockRowsByProductId = new Map(
      remoteInventoryStockRows
        .filter((row) => row.storeId === selectedStoreId)
        .map((row) => [row.productClientId, row]),
    );

    if (stockRowsByProductId.size > 0) {
      return posProducts.map((product) => {
        const stockRow = stockRowsByProductId.get(product.clientProductId);
        return {
          productId: product.id,
          productClientId: product.clientProductId,
          name: product.name,
          unitType: product.unitType,
          sellPrice: product.price,
          costPrice: product.costPrice,
          excludeFromPurchaseInvoice:
            product.excludeFromPurchaseInvoice ?? false,
          remainingQty: Number((stockRow?.remainingQty ?? 0).toFixed(3)),
          previousRemainingQty: Number(
            (stockRow?.previousRemainingQty ?? 0).toFixed(3),
          ),
          loggedToday: Number((stockRow?.loggedToday ?? 0).toFixed(3)),
        };
      });
    }

    if (isOnline) {
      return posProducts.map((product) => ({
        productId: product.id,
          productClientId: product.clientProductId,
        name: product.name,
        unitType: product.unitType,
        sellPrice: product.price,
        costPrice: product.costPrice,
        excludeFromPurchaseInvoice:
          product.excludeFromPurchaseInvoice ?? false,
        remainingQty: 0,
        previousRemainingQty: 0,
        loggedToday: 0,
      }));
    }

    return buildOfflineInventory({
      allMergedOrderRows, mergedPurchaseRows, mergedInventoryDestructions,
      latestInventoryAdjustmentByProduct, posProducts, productByNormalizedName, todayDate,
      normalizeProductKey, normalizeIsoTimestamp, toBusinessDateFromTimestamp, toIsoDateOnlyInTimeZone,
    });
  }, [
    allMergedOrderRows,
    latestInventoryAdjustmentByProduct,
    mergedInventoryDestructions,
    mergedPurchaseRows,
    posProducts,
    productByClientProductId,
    productByNormalizedName,
    isOnline,
    remoteInventoryStockRows,
    selectedStoreId,
    shouldComputePurchaseReports,
    todayDate,
  ]);

  const productSupplyRows = useMemo<ProductSupplyRow[]>(
    () =>
      productSupplyBaseRows.map((row) => ({
        ...row,
        receivedToday: Number(
          parseNumberInput(todaySupplyInputs[row.productId] ?? "0").toFixed(3),
        ),
      })),
    [productSupplyBaseRows, todaySupplyInputs],
  );

  const settlementInventoryDestructionRows = useMemo(
    () => {
      if (!shouldComputeSettlementReports) {
        return [];
      }

      return mergedInventoryDestructions
        .filter((item) =>
          isInCurrentSettlementCycle(
            toIsoDateOnlyInTimeZone(new Date(item.destroyedAt)),
            item.destroyedAt,
          ),
        )
        .map((item) => {
          const product = productByClientProductId.get(item.productClientId);
          return {
            id: item.clientDestructionId,
            productName: product?.name ?? item.productClientId,
            unitType: product?.unitType ?? 'PIECE',
            quantity: item.quantity,
            note: item.note,
            destroyedAt: item.destroyedAt,
          };
        });
    },
    [
      isInCurrentSettlementCycle,
      mergedInventoryDestructions,
      productByClientProductId,
      shouldComputeSettlementReports,
    ],
  );

  return {
    productSupplyRows, settlementInventoryDestructionRows, 
  };
}
