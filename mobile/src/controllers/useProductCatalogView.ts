import { useCallback, useMemo } from "react";
import { LocalProduct } from "../types";
import { POS_PRODUCT_COLUMNS_DESKTOP, POS_PRODUCT_COLUMNS_MOBILE, PosProductGridItem, normalizeProductKey, sortProductsByLocalOrder } from "../support/appSupport";

interface UseProductCatalogViewInput {
  width: number;
  isPosSplit: boolean;
  selectedStoreId: string;
  products: LocalProduct[];
  productOrderByStore: Record<string, string[]>;
}

export function useProductCatalogView(input: UseProductCatalogViewInput) {
  const {
    width, isPosSplit, selectedStoreId, products, productOrderByStore, 
  } = input;

  const orderedProductIdsForStore = useMemo(
    () => productOrderByStore[selectedStoreId] ?? [],
    [productOrderByStore, selectedStoreId],
  );
  const posProducts = useMemo(
    () => sortProductsByLocalOrder(products, orderedProductIdsForStore),
    [orderedProductIdsForStore, products],
  );
  const productOrderIndexById = useMemo(() => {
    const entries: Array<[string, number]> = [];
    posProducts.forEach((product, index) => {
      entries.push([product.id, index]);
      if (product.clientProductId !== product.id) {
        entries.push([product.clientProductId, index]);
      }
    });
    return new Map(entries);
  }, [posProducts]);
  const productOrderIndexByName = useMemo(
    () =>
      new Map(
        posProducts.map((product, index) => [
          normalizeProductKey(product.name),
          index,
        ]),
      ),
    [posProducts],
  );
  const getProductDisplayOrderIndex = useCallback(
    (productId?: string | null, productName?: string | null) => {
      if (productId) {
        const idIndex = productOrderIndexById.get(productId);
        if (idIndex !== undefined) {
          return idIndex;
        }
      }

      if (productName) {
        const nameIndex = productOrderIndexByName.get(
          normalizeProductKey(productName),
        );
        if (nameIndex !== undefined) {
          return nameIndex;
        }
      }

      return Number.MAX_SAFE_INTEGER;
    },
    [productOrderIndexById, productOrderIndexByName],
  );
  const compareProductDisplayRows = useCallback(
    (
      a: { productId?: string; name?: string; productName?: string },
      b: { productId?: string; name?: string; productName?: string },
    ) => {
      const aName = a.name ?? a.productName ?? "";
      const bName = b.name ?? b.productName ?? "";
      const aIndex = getProductDisplayOrderIndex(a.productId, aName);
      const bIndex = getProductDisplayOrderIndex(b.productId, bName);

      if (aIndex !== bIndex) {
        return aIndex - bIndex;
      }

      return aName.localeCompare(bName, "ar");
    },
    [getProductDisplayOrderIndex],
  );
  const productByNormalizedName = useMemo(
    () =>
      new Map(
        products.map((product) => [
          normalizeProductKey(product.name),
          product,
        ]),
      ),
    [products],
  );
  const productByClientProductId = useMemo(
    () => new Map(products.map((product) => [product.clientProductId, product])),
    [products],
  );
  const posProductGridData = useMemo<PosProductGridItem[]>(
    () => posProducts.map((item) => ({ ...item, key: item.id })),
    [posProducts],
  );
  const posProductColumns = useMemo(() => {
    if (isPosSplit) {
      return POS_PRODUCT_COLUMNS_DESKTOP;
    }

    return width < 520
      ? POS_PRODUCT_COLUMNS_MOBILE
      : POS_PRODUCT_COLUMNS_DESKTOP;
  }, [isPosSplit, width]);
  const posProductItemHeight = useMemo(() => {
    return isPosSplit ? 92 : 108;
  }, [isPosSplit]);

  return {
    posProducts, compareProductDisplayRows, productByNormalizedName, productByClientProductId, 
    posProductGridData, posProductColumns, posProductItemHeight, 
  };
}
