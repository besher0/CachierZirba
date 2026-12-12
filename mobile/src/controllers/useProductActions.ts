import { ApiError, patchProduct, postProduct, deleteProduct } from "../services/api";
import { CartItem, CreateProductPayload, LocalProduct, SyncJob, UpdateProductPayload } from "../types";
import { makeId, parseNumberInput } from "../support/appSupport";

interface UseProductActionsInput {
  isOnline: boolean;
  setStatusMessage: React.Dispatch<React.SetStateAction<string>>;
  selectedStoreId: string;
  setCart: React.Dispatch<React.SetStateAction<CartItem[]>>;
  products: LocalProduct[];
  setProducts: React.Dispatch<React.SetStateAction<LocalProduct[]>>;
  setProductOrderByStore: React.Dispatch<React.SetStateAction<Record<string, string[]>>>;
  setTodaySupplyInputs: React.Dispatch<React.SetStateAction<Record<string, string>>>;
  setIsProductFormOpen: React.Dispatch<React.SetStateAction<boolean>>;
  setProductEditingId: React.Dispatch<React.SetStateAction<string | null>>;
  productEditingId: string | null;
  setNewProductNameInput: React.Dispatch<React.SetStateAction<string>>;
  newProductNameInput: string;
  setNewProductUnitType: React.Dispatch<React.SetStateAction<"PIECE" | "KG">>;
  newProductUnitType: "PIECE" | "KG";
  setNewProductSellPriceInput: React.Dispatch<React.SetStateAction<string>>;
  newProductSellPriceInput: string;
  setNewProductCostPriceInput: React.Dispatch<React.SetStateAction<string>>;
  newProductCostPriceInput: string;
  setNewProductExcludeFromPurchaseInvoice: React.Dispatch<React.SetStateAction<boolean>>;
  newProductExcludeFromPurchaseInvoice: boolean;
  setSettlementActualInputs: React.Dispatch<React.SetStateAction<Record<string, string>>>;
  authToken: string;
  isAdmin: boolean;
  canManageInventory: boolean;
  logout: (message: string) => void;
  markProductSynced: (referenceId: string) => void;
  enqueueJob: (job: SyncJob) => void;
  refreshProductsData: () => Promise<boolean>;
}

export function useProductActions(input: UseProductActionsInput) {
  const {
    isOnline, setStatusMessage, selectedStoreId, setCart, products, setProducts, 
    setProductOrderByStore, setTodaySupplyInputs, setIsProductFormOpen, setProductEditingId, 
    productEditingId, setNewProductNameInput, newProductNameInput, setNewProductUnitType, 
    newProductUnitType, setNewProductSellPriceInput, newProductSellPriceInput, 
    setNewProductCostPriceInput, newProductCostPriceInput, setNewProductExcludeFromPurchaseInvoice, 
    newProductExcludeFromPurchaseInvoice, setSettlementActualInputs, authToken, isAdmin, 
    canManageInventory, logout, markProductSynced, enqueueJob, refreshProductsData, 
  } = input;

  const resetProductForm = () => {
    setNewProductNameInput('');
    setNewProductUnitType('PIECE');
    setNewProductSellPriceInput('');
    setNewProductCostPriceInput('');
    setNewProductExcludeFromPurchaseInvoice(false);
    setProductEditingId(null);
    setIsProductFormOpen(false);
  };

  const openProductCreateForm = () => {
    setNewProductNameInput('');
    setNewProductUnitType('PIECE');
    setNewProductSellPriceInput('');
    setNewProductCostPriceInput('');
    setNewProductExcludeFromPurchaseInvoice(false);
    setProductEditingId(null);
    setIsProductFormOpen(true);
  };

  const beginProductEdit = (productId: string) => {
    if (!canManageInventory) {
      setStatusMessage('وضع القراءة فقط: تعديل المنتجات متاح للكاشير أو الأدمن فقط.');
      return;
    }

    const product = products.find((item) => item.id === productId);
    if (!product) {
      return;
    }

    setProductEditingId(product.id);
    setNewProductNameInput(product.name);
    setNewProductUnitType(product.unitType);
    setNewProductSellPriceInput(String(product.price));
    setNewProductCostPriceInput(String(product.costPrice));
    setNewProductExcludeFromPurchaseInvoice(
      product.excludeFromPurchaseInvoice ?? false,
    );
    setIsProductFormOpen(true);
    setStatusMessage(`تعديل المنتج ${product.name}.`);
  };

  const saveProductDefinition = async () => {
    if (!canManageInventory) {
      setStatusMessage('وضع القراءة فقط: إضافة/تعديل المنتجات متاحة للكاشير أو الأدمن فقط.');
      return;
    }

    const name = newProductNameInput.trim();
    if (!name) {
      setStatusMessage('أدخل اسم المنتج.');
      return;
    }

    const sellPrice = parseNumberInput(newProductSellPriceInput);
    const costPrice = parseNumberInput(newProductCostPriceInput);
    if (sellPrice <= 0 || costPrice <= 0) {
      setStatusMessage('أدخل سعر بيع وسعر رأس مال صحيحين.');
      return;
    }

    const now = new Date().toISOString();
    const isEditing = Boolean(productEditingId);
    const existingProduct = isEditing
      ? products.find((item) => item.clientProductId === (productEditingId as string))
      : null;
    if (isEditing && !existingProduct) {
      setStatusMessage('تعذر إيجاد المنتج المطلوب تعديله.');
      return;
    }

    const clientProductId = isEditing ? (productEditingId as string) : makeId('prd');
    const nextProduct: LocalProduct = {
      id: clientProductId,
      clientProductId,
      name,
      unitType: newProductUnitType,
      price: sellPrice,
      costPrice,
      excludeFromPurchaseInvoice: newProductExcludeFromPurchaseInvoice,
      synced: false,
      createdLocallyAt: existingProduct?.createdLocallyAt ?? now,
      updatedLocallyAt: now,
    };

    setProducts((previous) => {
      const next = isEditing
        ? previous.map((item) =>
            item.clientProductId === nextProduct.clientProductId ? nextProduct : item,
          )
        : [...previous, nextProduct];
      return next.sort((a, b) => a.name.localeCompare(b.name, 'ar'));
    });

    if (isEditing) {
      setCart((previous) =>
        previous.map((item) =>
          item.id === nextProduct.id
            ? {
                ...item,
                name: nextProduct.name,
                unitType: nextProduct.unitType,
                price: nextProduct.price,
                costPrice: nextProduct.costPrice,
                excludeFromPurchaseInvoice:
                  nextProduct.excludeFromPurchaseInvoice,
              }
            : item,
        ),
      );
    }

    const createPayload: CreateProductPayload = {
      clientProductId,
      name,
      unitType: newProductUnitType,
      price: sellPrice,
      costPrice,
      excludeFromPurchaseInvoice: newProductExcludeFromPurchaseInvoice,
      syncedAt: now,
    };
    const updatePayload: UpdateProductPayload = {
      name,
      unitType: newProductUnitType,
      price: sellPrice,
      costPrice,
      excludeFromPurchaseInvoice: newProductExcludeFromPurchaseInvoice,
      syncedAt: now,
    };

    const syncJob: SyncJob = isEditing
      ? {
          id: makeId('job'),
          referenceId: clientProductId,
          retries: 0,
          createdAt: now,
          entity: 'PRODUCT',
          action: 'UPDATE',
          payload: { ...updatePayload, storeId: selectedStoreId },
        }
      : {
          id: makeId('job'),
          referenceId: clientProductId,
          retries: 0,
          createdAt: now,
          entity: 'PRODUCT',
          action: 'CREATE',
          payload: createPayload,
        };

    resetProductForm();

    if (isOnline && authToken) {
      try {
        if (isEditing) {
          await patchProduct(authToken, clientProductId, updatePayload);
        } else {
          await postProduct(authToken, createPayload);
        }

        markProductSynced(clientProductId);
        void refreshProductsData();
        setStatusMessage(isEditing ? `تم تعديل المنتج ${name} على السيرفر.` : `تمت إضافة المنتج ${name} على السيرفر.`);
        return;
      } catch (error: unknown) {
        enqueueJob(syncJob);
        if (error instanceof ApiError && error.status === 401) {
          logout('انتهت الجلسة وتم حفظ المنتج محلياً لحين تسجيل الدخول.');
          return;
        }

        setStatusMessage(
          isEditing
            ? `تم تعديل المنتج ${name} محلياً بانتظار المزامنة.`
            : `تمت إضافة المنتج ${name} محلياً بانتظار المزامنة.`,
        );
        return;
      }
    }

    enqueueJob(syncJob);
    setStatusMessage(
      isEditing
        ? `لا يوجد إنترنت: تم تعديل المنتج ${name} محلياً بانتظار المزامنة.`
        : `لا يوجد إنترنت: تمت إضافة المنتج ${name} محلياً بانتظار المزامنة.`,
    );
  };

  const deleteProductDefinition = async (productId: string) => {
    if (!isAdmin) {
      setStatusMessage('حذف المنتجات متاح للأدمن فقط.');
      return;
    }

    const product = products.find((item) => item.id === productId);
    if (!product) {
      return;
    }

    const now = new Date().toISOString();
    setProducts((previous) => previous.filter((item) => item.id !== productId));
    setCart((previous) => previous.filter((item) => item.id !== productId));
    if (selectedStoreId) {
      setProductOrderByStore((previous) => ({
        ...previous,
        [selectedStoreId]: (previous[selectedStoreId] ?? []).filter((id) => id !== productId),
      }));
    }
    setTodaySupplyInputs((previous) => {
      const next = { ...previous };
      delete next[productId];
      return next;
    });
    setSettlementActualInputs((previous) => {
      const next = { ...previous };
      delete next[productId];
      return next;
    });

    if (productEditingId === productId) {
      resetProductForm();
    }

    const syncJob: SyncJob = {
      id: makeId('job'),
      referenceId: product.clientProductId,
      retries: 0,
      createdAt: now,
      entity: 'PRODUCT',
      action: 'DELETE',
      payload: { clientProductId: product.clientProductId },
    };

    if (isOnline && authToken) {
      try {
        await deleteProduct(authToken, product.clientProductId);
        void refreshProductsData();
        setStatusMessage(`تم حذف المنتج ${product.name} من السيرفر.`);
        return;
      } catch (error: unknown) {
        enqueueJob(syncJob);
        if (error instanceof ApiError && error.status === 401) {
          logout('انتهت الجلسة وتم حفظ حذف المنتج محلياً لحين تسجيل الدخول.');
          return;
        }

        setStatusMessage(`تم حذف المنتج ${product.name} محلياً بانتظار المزامنة.`);
        return;
      }
    }

    enqueueJob(syncJob);
    setStatusMessage(`لا يوجد إنترنت: تم حذف المنتج ${product.name} محلياً بانتظار المزامنة.`);
  };

  return {
    resetProductForm, openProductCreateForm, beginProductEdit, saveProductDefinition, 
    deleteProductDefinition, 
  };
}
