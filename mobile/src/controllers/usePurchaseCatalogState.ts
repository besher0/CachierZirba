import { useState } from "react";
import { PRODUCT_CATALOG } from "../config";
import { LocalProduct, ProductTemplate } from "../types";
import { toIsoDateOnlyInTimeZone } from "../utils/businessDate";
import { toLocalProduct } from "../support/appSupport";

export function usePurchaseCatalogState() {
  const [purchaseFilterProduct, setPurchaseFilterProduct] = useState("");
  const [purchaseFilterFrom, setPurchaseFilterFrom] = useState("");
  const [purchaseFilterTo, setPurchaseFilterTo] = useState("");
  const [purchaseInvoiceDateInput, setPurchaseInvoiceDateInput] = useState(
    () => toIsoDateOnlyInTimeZone(new Date()),
  );
  const [activePurchaseInvoiceDate, setActivePurchaseInvoiceDate] = useState(
    () => toIsoDateOnlyInTimeZone(new Date()),
  );
  const [purchaseInvoiceNotesByKey, setPurchaseInvoiceNotesByKey] = useState<
    Record<string, string>
  >({});
  const [purchaseInvoiceNoteInput, setPurchaseInvoiceNoteInput] =
    useState("");
  const [tawasiCapitalInput, setTawasiCapitalInput] = useState("");
  const [tawasiSellPriceInput, setTawasiSellPriceInput] = useState("");
  const [tawasiNoteInput, setTawasiNoteInput] = useState("");
  const [supplyPaymentAmountInput, setSupplyPaymentAmountInput] = useState("");
  const [supplyPaymentNoteInput, setSupplyPaymentNoteInput] = useState("");
  const [products, setProducts] = useState<LocalProduct[]>(
    PRODUCT_CATALOG.map((item) => toLocalProduct(item)),
  );
  const [productOrderByStore, setProductOrderByStore] = useState<
    Record<string, string[]>
  >({});
  const [todaySupplyInputs, setTodaySupplyInputs] = useState<
    Record<string, string>
  >({});
  const [isProductFormOpen, setIsProductFormOpen] = useState(false);
  const [productEditingId, setProductEditingId] = useState<string | null>(null);
  const [newProductNameInput, setNewProductNameInput] = useState("");
  const [newProductUnitType, setNewProductUnitType] =
    useState<ProductTemplate["unitType"]>("PIECE");
  const [newProductSellPriceInput, setNewProductSellPriceInput] = useState("");
  const [newProductCostPriceInput, setNewProductCostPriceInput] = useState("");
  const [
    newProductExcludeFromPurchaseInvoice,
    setNewProductExcludeFromPurchaseInvoice,
  ] = useState(false);

  return {
    purchaseFilterProduct, setPurchaseFilterProduct, purchaseFilterFrom, setPurchaseFilterFrom, 
    purchaseFilterTo, setPurchaseFilterTo, purchaseInvoiceDateInput, setPurchaseInvoiceDateInput, 
    activePurchaseInvoiceDate, setActivePurchaseInvoiceDate, setPurchaseInvoiceNotesByKey, 
    purchaseInvoiceNotesByKey, setPurchaseInvoiceNoteInput, purchaseInvoiceNoteInput, 
    setTawasiCapitalInput, tawasiCapitalInput, setTawasiSellPriceInput, tawasiSellPriceInput, 
    setTawasiNoteInput, tawasiNoteInput, setSupplyPaymentAmountInput, supplyPaymentAmountInput, 
    setSupplyPaymentNoteInput, supplyPaymentNoteInput, products, setProducts, productOrderByStore, 
    setProductOrderByStore, todaySupplyInputs, setTodaySupplyInputs, setIsProductFormOpen, 
    isProductFormOpen, setProductEditingId, productEditingId, setNewProductNameInput, 
    newProductNameInput, setNewProductUnitType, newProductUnitType, setNewProductSellPriceInput, 
    newProductSellPriceInput, setNewProductCostPriceInput, newProductCostPriceInput, 
    setNewProductExcludeFromPurchaseInvoice, newProductExcludeFromPurchaseInvoice, 
  };
}
