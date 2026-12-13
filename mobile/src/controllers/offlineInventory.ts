import type { LocalProduct } from "../types";
import type { OrderHistoryRow, PurchaseRow, ProductSupplyRow } from "../support/appSupport";

interface OfflineInventoryInput {
  allMergedOrderRows: OrderHistoryRow[];
  mergedPurchaseRows: PurchaseRow[];
  mergedInventoryDestructions: Array<{ productClientId: string; quantity: number; destroyedAt: string }>;
  latestInventoryAdjustmentByProduct: ReadonlyMap<string, { actualQuantity: number; adjustedAt: string }>;
  posProducts: LocalProduct[];
  productByNormalizedName: ReadonlyMap<string, LocalProduct>;
  todayDate: string;
  normalizeProductKey: (value: string) => string;
  normalizeIsoTimestamp: (value: string | null | undefined) => string | null | undefined;
  toBusinessDateFromTimestamp: (value: string) => string;
  toIsoDateOnlyInTimeZone: (value: Date) => string;
}

export function buildOfflineInventory(input: OfflineInventoryInput): Array<Omit<ProductSupplyRow, "receivedToday">> {
  const {
    allMergedOrderRows, mergedPurchaseRows, mergedInventoryDestructions,
    latestInventoryAdjustmentByProduct, posProducts, productByNormalizedName, todayDate,
    normalizeProductKey, normalizeIsoTimestamp, toBusinessDateFromTimestamp, toIsoDateOnlyInTimeZone,
  } = input;
  const purchasedByProduct = new Map<string, number>();
  const soldByProduct = new Map<string, number>();
  const refundedByProduct = new Map<string, number>();
  const destroyedByProduct = new Map<string, number>();
  const previousPurchasedByProduct = new Map<string, number>();
  const previousSoldByProduct = new Map<string, number>();
  const previousRefundedByProduct = new Map<string, number>();
  const previousDestroyedByProduct = new Map<string, number>();
  const todayReceivedByProduct = new Map<string, number>();

  mergedPurchaseRows.forEach((entry) => {
    if (entry.purchaseKind === 'PAYMENT') return;
    const key = entry.productClientId || productByNormalizedName.get(normalizeProductKey(entry.productName))?.clientProductId;
    if (!key) return;
    if (entry.purchaseDate === todayDate) {
      todayReceivedByProduct.set(
        key,
        (todayReceivedByProduct.get(key) ?? 0) + entry.quantity,
      );
    }

    const adjustment = latestInventoryAdjustmentByProduct.get(key);
    const purchaseTime = normalizeIsoTimestamp(entry.occurredAt);
    const adjustmentTime = normalizeIsoTimestamp(adjustment?.adjustedAt);
    if (
      adjustmentTime &&
      purchaseTime &&
      purchaseTime <= adjustmentTime
    ) {
      return;
    }

    purchasedByProduct.set(
      key,
      (purchasedByProduct.get(key) ?? 0) + entry.quantity,
    );
    if (entry.purchaseDate < todayDate) {
      previousPurchasedByProduct.set(
        key,
        (previousPurchasedByProduct.get(key) ?? 0) + entry.quantity,
      );
    }
  });

  allMergedOrderRows.forEach((order) => {
    const orderDate = toBusinessDateFromTimestamp(order.orderedAt);
    order.items.forEach((item) => {
      const key = item.productClientId || productByNormalizedName.get(normalizeProductKey(item.productName))?.clientProductId;
      if (!key) return;
      const adjustment = latestInventoryAdjustmentByProduct.get(key);
      const orderTime = normalizeIsoTimestamp(order.orderedAt);
      const adjustmentTime = normalizeIsoTimestamp(adjustment?.adjustedAt);
      if (adjustmentTime && orderTime && orderTime <= adjustmentTime) {
        return;
      }

      if (order.status === "REFUNDED") {
        refundedByProduct.set(
          key,
          (refundedByProduct.get(key) ?? 0) + item.quantity,
        );
        if (orderDate < todayDate) {
          previousRefundedByProduct.set(
            key,
            (previousRefundedByProduct.get(key) ?? 0) + item.quantity,
          );
        }
      } else {
        soldByProduct.set(key, (soldByProduct.get(key) ?? 0) + item.quantity);
        if (orderDate < todayDate) {
          previousSoldByProduct.set(
            key,
            (previousSoldByProduct.get(key) ?? 0) + item.quantity,
          );
        }
      }
    });
  });

  mergedInventoryDestructions.forEach((destruction) => {
    const adjustment = latestInventoryAdjustmentByProduct.get(destruction.productClientId);
    const destructionTime = normalizeIsoTimestamp(destruction.destroyedAt);
    const adjustmentTime = normalizeIsoTimestamp(adjustment?.adjustedAt);
    if (
      adjustmentTime &&
      destructionTime &&
      destructionTime <= adjustmentTime
    ) {
      return;
    }

    const key = destruction.productClientId;
    destroyedByProduct.set(
      key,
      (destroyedByProduct.get(key) ?? 0) + destruction.quantity,
    );
    if (
      destructionTime &&
      toIsoDateOnlyInTimeZone(new Date(destructionTime)) < todayDate
    ) {
      previousDestroyedByProduct.set(
        key,
        (previousDestroyedByProduct.get(key) ?? 0) + destruction.quantity,
      );
    }
  });

  return posProducts.map((product) => {
    const key = product.clientProductId;
    const purchased = purchasedByProduct.get(key) ?? 0;
    const sold = soldByProduct.get(key) ?? 0;
    const refunded = refundedByProduct.get(key) ?? 0;
    const destroyed = destroyedByProduct.get(key) ?? 0;
    const previousPurchased = previousPurchasedByProduct.get(key) ?? 0;
    const previousSold = previousSoldByProduct.get(key) ?? 0;
    const previousRefunded = previousRefundedByProduct.get(key) ?? 0;
    const previousDestroyed = previousDestroyedByProduct.get(key) ?? 0;
    const inventoryBaseline =
      latestInventoryAdjustmentByProduct.get(product.clientProductId)
        ?.actualQuantity ?? 0;
    const remainingQty = Number(
      (inventoryBaseline + purchased - sold + refunded - destroyed).toFixed(3),
    );
    const previousRemainingQty = Number(
      (
        inventoryBaseline +
        previousPurchased -
        previousSold +
        previousRefunded -
        previousDestroyed
      ).toFixed(3),
    );
    const loggedToday = Number(
      (todayReceivedByProduct.get(key) ?? 0).toFixed(3),
    );
    return {
      productId: product.id,
      productClientId: product.clientProductId,
      name: product.name,
      unitType: product.unitType,
      sellPrice: product.price,
      costPrice: product.costPrice,
      excludeFromPurchaseInvoice:
        product.excludeFromPurchaseInvoice ?? false,
      remainingQty,
      previousRemainingQty,
      loggedToday,
    };
  });
}
