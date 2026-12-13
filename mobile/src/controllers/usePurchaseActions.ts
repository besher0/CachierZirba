import { STORAGE_KEYS } from "../config";
import { ApiError, deletePurchase, postPurchase } from "../services/api";
import { ApiPurchase, AuthSession, CreatePurchasePayload, LocalPurchase, SyncJob } from "../types";
import { ProductSupplyRow, makeId, normalizeNumericInputText, parseNumberInput, toIsoDateOnly } from "../support/appSupport";

interface UsePurchaseActionsInput {
  session: AuthSession | null;
  isOnline: boolean;
  isSavingTawasi: boolean;
  setIsSavingTawasi: React.Dispatch<React.SetStateAction<boolean>>;
  isSavingSupplyPayment: boolean;
  setIsSavingSupplyPayment: React.Dispatch<React.SetStateAction<boolean>>;
  pendingPurchaseDeleteIds: Record<string, true>;
  setPendingPurchaseDeleteIds: React.Dispatch<React.SetStateAction<Record<string, true>>>;
  setStatusMessage: React.Dispatch<React.SetStateAction<string>>;
  selectedStoreId: string;
  setPurchases: React.Dispatch<React.SetStateAction<LocalPurchase[]>>;
  purchases: LocalPurchase[];
  tawasiCapitalInput: string;
  setTawasiCapitalInput: React.Dispatch<React.SetStateAction<string>>;
  tawasiSellPriceInput: string;
  setTawasiSellPriceInput: React.Dispatch<React.SetStateAction<string>>;
  tawasiNoteInput: string;
  setTawasiNoteInput: React.Dispatch<React.SetStateAction<string>>;
  supplyPaymentAmountInput: string;
  setSupplyPaymentAmountInput: React.Dispatch<React.SetStateAction<string>>;
  supplyPaymentNoteInput: string;
  setSupplyPaymentNoteInput: React.Dispatch<React.SetStateAction<string>>;
  setTodaySupplyInputs: React.Dispatch<React.SetStateAction<Record<string, string>>>;
  todaySupplyInputs: Record<string, string>;
  authToken: string;
  isCashier: boolean;
  canManageInventory: boolean;
  assignedStoreId: string | null;
  productSupplyRows: ProductSupplyRow[];
  logout: (message: string) => void;
  persistArrayDeferred: (key: string, value: unknown[]) => void;
  markPurchaseSynced: (referenceId: string) => void;
  upsertRemotePurchase: (purchase: ApiPurchase) => void;
  removeRemotePurchase: (clientPurchaseId: string) => void;
  enqueueJob: (job: SyncJob) => void;
}

export function usePurchaseActions(input: UsePurchaseActionsInput) {
  const {
    session, isOnline, isSavingTawasi, setIsSavingTawasi, isSavingSupplyPayment, 
    setIsSavingSupplyPayment, pendingPurchaseDeleteIds, setPendingPurchaseDeleteIds, setStatusMessage, 
    selectedStoreId, setPurchases, purchases, tawasiCapitalInput, setTawasiCapitalInput, 
    tawasiSellPriceInput, setTawasiSellPriceInput, tawasiNoteInput, setTawasiNoteInput, 
    supplyPaymentAmountInput, setSupplyPaymentAmountInput, supplyPaymentNoteInput, 
    setSupplyPaymentNoteInput, setTodaySupplyInputs, todaySupplyInputs, authToken, isCashier, 
    canManageInventory, assignedStoreId, productSupplyRows, logout, persistArrayDeferred, 
    markPurchaseSynced, upsertRemotePurchase, removeRemotePurchase, enqueueJob, 
  } = input;

  const updateTodaySupplyInput = (productId: string, value: string) => {
    const normalized = normalizeNumericInputText(value);
    if (normalized && !/^\d*\.?\d*$/.test(normalized)) {
      return;
    }

    setTodaySupplyInputs((previous) => ({
      ...previous,
      [productId]: normalized,
    }));
  };

  const receiveTodaySupplies = async () => {
    if (!session) {
      setStatusMessage('سجّل الدخول أولاً.');
      return;
    }

    if (!canManageInventory) {
      setStatusMessage('وضع القراءة فقط: استلام التوريدات متاح للكاشير أو الأدمن فقط.');
      return;
    }

    const effectiveStoreId = isCashier ? assignedStoreId ?? '' : selectedStoreId;
    if (!effectiveStoreId) {
      setStatusMessage('اختر المحل أولاً.');
      return;
    }

    const rowsToReceive = productSupplyRows.filter(
      (row) => row.receivedToday > 0 && !row.excludeFromPurchaseInvoice,
    );
    if (rowsToReceive.length === 0) {
      setStatusMessage(
        'أدخل كميات لمنتجات تدخل في فاتورة التوريدات، أو استخدم زر "جرد فقط" للمنتجات الخاصة.',
      );
      return;
    }

    const missingCost = rowsToReceive.find((row) => row.costPrice <= 0);
    if (missingCost) {
      setStatusMessage(`حدد سعر رأس المال للمنتج ${missingCost.name} قبل الاستلام.`);
      return;
    }

    const nowDate = new Date();
    const now = nowDate.toISOString();
    const purchaseDate = toIsoDateOnly(nowDate);

    const localRecords: LocalPurchase[] = rowsToReceive.map((row) => {
      const payload: CreatePurchasePayload = {
        clientPurchaseId: makeId('pur'),
        storeId: effectiveStoreId,
        productClientId: row.productClientId,
        productName: row.name,
        quantity: row.receivedToday,
        unitCost: row.costPrice,
        totalCost: Number((row.receivedToday * row.costPrice).toFixed(2)),
        purchaseKind: 'SUPPLY',
        paymentAmount: 0,
        purchaseDate,
        note: `توريد يومي (${row.unitType === 'KG' ? 'كغ' : 'قطعة'})`,
        syncedAt: now,
      };

      return {
        ...payload,
        synced: false,
        createdLocallyAt: now,
        updatedLocallyAt: now,
      };
    });

    setPurchases((previous) => {
      const next = [...localRecords, ...previous];
      persistArrayDeferred(STORAGE_KEYS.purchases, next);
      return next;
    });

    setTodaySupplyInputs((previous) => {
      const next = { ...previous };
      rowsToReceive.forEach((row) => {
        delete next[row.productId];
      });
      return next;
    });

    let syncedCount = 0;
    let queuedCount = 0;

    for (const record of localRecords) {
      const payload: CreatePurchasePayload = {
        clientPurchaseId: record.clientPurchaseId,
        storeId: record.storeId,
        productClientId: record.productClientId,
        productName: record.productName,
        quantity: record.quantity,
        unitCost: record.unitCost,
        totalCost: record.totalCost,
        purchaseKind: record.purchaseKind,
        sellPrice: record.sellPrice,
        paymentAmount: record.paymentAmount,
        purchaseDate: record.purchaseDate,
        note: record.note ?? undefined,
        syncedAt: record.syncedAt,
      };

      const syncJob: SyncJob = {
        id: makeId('job'),
        referenceId: record.clientPurchaseId,
        retries: 0,
        createdAt: now,
        entity: 'PURCHASE',
        action: 'CREATE',
        payload,
      };

      if (isOnline && authToken) {
        try {
          const remotePurchase = await postPurchase(authToken, payload);
          markPurchaseSynced(record.clientPurchaseId);
          upsertRemotePurchase(remotePurchase as ApiPurchase);
          syncedCount += 1;
          continue;
        } catch (error: unknown) {
          enqueueJob(syncJob);
          queuedCount += 1;

          if (error instanceof ApiError && error.status === 401) {
            logout('انتهت الجلسة وتم حفظ التوريد محلياً لحين تسجيل الدخول.');
            return;
          }

          continue;
        }
      }

      enqueueJob(syncJob);
      queuedCount += 1;
    }

    if (isOnline && authToken && queuedCount === 0) {
      setStatusMessage(`تم استلام ${syncedCount} توريد اليوم على السيرفر.`);
      return;
    }

    if (queuedCount > 0) {
      setStatusMessage(`تم حفظ ${rowsToReceive.length} توريد محلياً بانتظار المزامنة.`);
      return;
    }

    setStatusMessage(`تم استلام ${rowsToReceive.length} توريد.`);
  };

  const registerStockOnlySupply = async (productId: string) => {
    if (!session) {
      setStatusMessage('سجّل الدخول أولاً.');
      return;
    }

    if (!canManageInventory) {
      setStatusMessage('وضع القراءة فقط: تسجيل الجرد متاح للكاشير أو الأدمن فقط.');
      return;
    }

    const effectiveStoreId = isCashier ? assignedStoreId ?? '' : selectedStoreId;
    if (!effectiveStoreId) {
      setStatusMessage('اختر المحل أولاً.');
      return;
    }

    const row = productSupplyRows.find((item) => item.productId === productId);
    if (!row || !row.excludeFromPurchaseInvoice) {
      setStatusMessage('اختر منتج جرد فقط قبل التسجيل.');
      return;
    }

    const quantity = parseNumberInput(todaySupplyInputs[productId] ?? '');
    if (quantity <= 0) {
      setStatusMessage('أدخل كمية الجرد فقط في خانة "نزل اليوم" أولاً.');
      return;
    }

    const nowDate = new Date();
    const now = nowDate.toISOString();
    const purchaseDate = toIsoDateOnly(nowDate);
    const payload: CreatePurchasePayload = {
      clientPurchaseId: makeId('pur'),
      storeId: effectiveStoreId,
      productClientId: row.productClientId,
        productName: row.name,
      quantity,
      unitCost: 0,
      totalCost: 0,
      purchaseKind: 'STOCK_ONLY',
      sellPrice: row.sellPrice,
      paymentAmount: 0,
      purchaseDate,
      note: 'جرد فقط خارج فاتورة التوريدات',
      syncedAt: now,
    };
    const localRecord: LocalPurchase = {
      ...payload,
      synced: false,
      createdLocallyAt: now,
      updatedLocallyAt: now,
    };

    setPurchases((previous) => {
      const next = [localRecord, ...previous];
      persistArrayDeferred(STORAGE_KEYS.purchases, next);
      return next;
    });

    setTodaySupplyInputs((previous) => {
      const next = { ...previous };
      delete next[productId];
      return next;
    });

    const syncJob: SyncJob = {
      id: makeId('job'),
      referenceId: localRecord.clientPurchaseId,
      retries: 0,
      createdAt: now,
      entity: 'PURCHASE',
      action: 'CREATE',
      payload,
    };

    if (isOnline && authToken) {
      try {
        const remotePurchase = await postPurchase(authToken, payload);
        markPurchaseSynced(localRecord.clientPurchaseId);
        upsertRemotePurchase(remotePurchase as ApiPurchase);
        setStatusMessage(`تم تسجيل جرد فقط للمنتج ${row.name}.`);
        return;
      } catch (error: unknown) {
        enqueueJob(syncJob);

        if (error instanceof ApiError && error.status === 401) {
          logout('انتهت الجلسة وتم حفظ الجرد محلياً لحين تسجيل الدخول.');
          return;
        }

        setStatusMessage(`تم حفظ جرد المنتج ${row.name} محلياً بانتظار المزامنة.`);
        return;
      }
    }

    enqueueJob(syncJob);
    setStatusMessage(`لا يوجد إنترنت: تم تخزين جرد المنتج ${row.name} محلياً.`);
  };

  const registerTawasiSupply = async () => {
    if (isSavingTawasi) {
      return;
    }

    if (!session) {
      setStatusMessage('سجّل الدخول أولاً.');
      return;
    }

    if (!canManageInventory) {
      setStatusMessage('وضع القراءة فقط: تسجيل التواصي متاح للكاشير أو الأدمن فقط.');
      return;
    }

    const effectiveStoreId = isCashier ? assignedStoreId ?? '' : selectedStoreId;
    if (!effectiveStoreId) {
      setStatusMessage('اختر المحل أولاً.');
      return;
    }

    const capitalAmount = parseNumberInput(tawasiCapitalInput);
    const sellAmount = parseNumberInput(tawasiSellPriceInput);
    if (capitalAmount <= 0 || sellAmount <= 0) {
      setStatusMessage('أدخل رأس مال وسعر مبيع صحيحين للتواصي.');
      return;
    }

    setIsSavingTawasi(true);
    const nowDate = new Date();
    const now = nowDate.toISOString();
    const tawasiNote = tawasiNoteInput.trim();
    const payload: CreatePurchasePayload = {
      clientPurchaseId: makeId('pur'),
      storeId: effectiveStoreId,
      productName: 'تواصي',
      quantity: 1,
      unitCost: capitalAmount,
      totalCost: capitalAmount,
      purchaseKind: 'TAWASI',
      sellPrice: sellAmount,
      paymentAmount: 0,
      purchaseDate: toIsoDateOnly(nowDate),
      note: tawasiNote || undefined,
      syncedAt: now,
    };

    const localRecord: LocalPurchase = {
      ...payload,
      synced: false,
      createdLocallyAt: now,
      updatedLocallyAt: now,
    };

    setPurchases((previous) => {
      const next = [localRecord, ...previous];
      persistArrayDeferred(STORAGE_KEYS.purchases, next);
      return next;
    });

    setTawasiCapitalInput('');
    setTawasiSellPriceInput('');
    setTawasiNoteInput('');

    const syncJob: SyncJob = {
      id: makeId('job'),
      referenceId: localRecord.clientPurchaseId,
      retries: 0,
      createdAt: now,
      entity: 'PURCHASE',
      action: 'CREATE',
      payload,
    };

    if (isOnline && authToken) {
      try {
        const remotePurchase = await postPurchase(authToken, payload);
        markPurchaseSynced(localRecord.clientPurchaseId);
        upsertRemotePurchase(remotePurchase as ApiPurchase);
        setIsSavingTawasi(false);
        setStatusMessage('تم تسجيل التواصي على السيرفر.');
        return;
      } catch (error: unknown) {
        enqueueJob(syncJob);

        if (error instanceof ApiError && error.status === 401) {
          setIsSavingTawasi(false);
          logout('انتهت الجلسة وتم حفظ التواصي محلياً لحين تسجيل الدخول.');
          return;
        }

        setIsSavingTawasi(false);
        setStatusMessage('تم حفظ التواصي محلياً بانتظار المزامنة.');
        return;
      }
    }

    enqueueJob(syncJob);
    setIsSavingTawasi(false);
    setStatusMessage('لا يوجد إنترنت: تم تخزين التواصي محلياً.');
  };

  const registerSupplyPayment = async () => {
    if (isSavingSupplyPayment) {
      return;
    }

    if (!session) {
      setStatusMessage('سجّل الدخول أولاً.');
      return;
    }

    if (!canManageInventory) {
      setStatusMessage('وضع القراءة فقط: تسجيل دفعات التوريدات غير متاح.');
      return;
    }

    const effectiveStoreId = isCashier ? assignedStoreId ?? '' : selectedStoreId;
    if (!effectiveStoreId) {
      setStatusMessage('اختر المحل أولاً.');
      return;
    }

    const paymentAmount = parseNumberInput(supplyPaymentAmountInput);
    if (paymentAmount <= 0) {
      setStatusMessage('أدخل قيمة دفعة صحيحة.');
      return;
    }

    setIsSavingSupplyPayment(true);
    const nowDate = new Date();
    const now = nowDate.toISOString();
    const payload: CreatePurchasePayload = {
      clientPurchaseId: makeId('pay'),
      storeId: effectiveStoreId,
      productName: 'دفعة فاتورة التوريدات',
      quantity: 0,
      unitCost: 0,
      totalCost: 0,
      purchaseKind: 'PAYMENT',
      paymentAmount,
      purchaseDate: toIsoDateOnly(nowDate),
      note: supplyPaymentNoteInput.trim() || undefined,
      syncedAt: now,
    };
    const localRecord: LocalPurchase = {
      ...payload,
      synced: false,
      createdLocallyAt: now,
      updatedLocallyAt: now,
    };

    setPurchases((previous) => {
      const next = [localRecord, ...previous];
      persistArrayDeferred(STORAGE_KEYS.purchases, next);
      return next;
    });
    setSupplyPaymentAmountInput('');
    setSupplyPaymentNoteInput('');

    const syncJob: SyncJob = {
      id: makeId('job'),
      referenceId: localRecord.clientPurchaseId,
      retries: 0,
      createdAt: now,
      entity: 'PURCHASE',
      action: 'CREATE',
      payload,
    };

    if (isOnline && authToken) {
      try {
        const remotePurchase = await postPurchase(authToken, payload);
        markPurchaseSynced(localRecord.clientPurchaseId);
        upsertRemotePurchase(remotePurchase as ApiPurchase);
        setIsSavingSupplyPayment(false);
        setStatusMessage('تم تسجيل دفعة فاتورة التوريدات من دون احتسابها في التسوية.');
        return;
      } catch (error: unknown) {
        enqueueJob(syncJob);
        if (error instanceof ApiError && error.status === 401) {
          setIsSavingSupplyPayment(false);
          logout('انتهت الجلسة وتم حفظ الدفعة محلياً.');
          return;
        }
        setIsSavingSupplyPayment(false);
        setStatusMessage('تم حفظ الدفعة محلياً بانتظار المزامنة.');
        return;
      }
    }

    enqueueJob(syncJob);
    setIsSavingSupplyPayment(false);
    setStatusMessage('لا يوجد إنترنت: تم تخزين الدفعة محلياً.');
  };

  const deletePurchaseRecord = async (clientPurchaseId: string) => {
    if (!canManageInventory) {
      setStatusMessage('وضع القراءة فقط: حذف المشتريات متاح للكاشير أو الأدمن فقط.');
      return;
    }

    if (pendingPurchaseDeleteIds[clientPurchaseId]) {
      return;
    }

    setPendingPurchaseDeleteIds((previous) => ({
      ...previous,
      [clientPurchaseId]: true,
    }));
    const finishDelete = () => {
      setPendingPurchaseDeleteIds((previous) => {
        const { [clientPurchaseId]: _, ...next } = previous;
        return next;
      });
    };

    const now = new Date().toISOString();
    const existingPurchase = purchases.find(
      (item) => item.clientPurchaseId === clientPurchaseId,
    );
    setPurchases((previous) => {
      const next = previous.filter((item) => item.clientPurchaseId !== clientPurchaseId);
      persistArrayDeferred(STORAGE_KEYS.purchases, next);
      return next;
    });

    const syncJob: SyncJob = {
      id: makeId('job'),
      referenceId: clientPurchaseId,
      retries: 0,
      createdAt: now,
      entity: 'PURCHASE',
      action: 'DELETE',
      payload: { clientPurchaseId, storeId: existingPurchase?.storeId },
    };

    if (isOnline && authToken) {
      try {
        await deletePurchase(authToken, clientPurchaseId);
        removeRemotePurchase(clientPurchaseId);
        finishDelete();
        setStatusMessage('تم حذف التوريد من السيرفر.');
        return;
      } catch {
        enqueueJob(syncJob);
        finishDelete();
        setStatusMessage('تم حذف التوريد محلياً بانتظار المزامنة.');
        return;
      }
    }

    enqueueJob(syncJob);
    finishDelete();
    setStatusMessage('تم حذف التوريد محلياً بانتظار المزامنة.');
  };

  return {
    updateTodaySupplyInput, receiveTodaySupplies, registerStockOnlySupply, registerTawasiSupply, 
    registerSupplyPayment, deletePurchaseRecord, 
  };
}
