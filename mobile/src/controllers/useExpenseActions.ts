import * as ImagePicker from "expo-image-picker";
import { STORAGE_KEYS } from "../config";
import { deleteExpense, patchExpense, postExpense } from "../services/api";
import { AppScreenKey, AuthSession, CreateExpensePayload, ExpenseCategory, LocalExpense, SyncJob, UpdateExpensePayload } from "../types";
import { ExpenseCategoryOption, ExpenseRow, isRemoteUri, makeId, mergeExpenseCategoryOptions, normalizeExpenseCategoryValue, parseNumberInput, persistExpenseImageLocally, saveArray, toIsoDateOnly, uploadExpenseImageToCloudinary } from "../support/appSupport";

interface UseExpenseActionsInput {
  session: AuthSession | null;
  setActiveScreen: React.Dispatch<React.SetStateAction<AppScreenKey>>;
  isOnline: boolean;
  setStatusMessage: React.Dispatch<React.SetStateAction<string>>;
  selectedStoreId: string;
  setExpenses: React.Dispatch<React.SetStateAction<LocalExpense[]>>;
  expenses: LocalExpense[];
  setSelectedExpenseDetails: React.Dispatch<React.SetStateAction<ExpenseRow | null>>;
  selectedExpenseDetails: ExpenseRow | null;
  setExpenseEditingId: React.Dispatch<React.SetStateAction<string | null>>;
  expenseEditingId: string | null;
  setExpenseDateInput: React.Dispatch<React.SetStateAction<string>>;
  expenseDateInput: string;
  setExpenseCategoryOptions: React.Dispatch<React.SetStateAction<ExpenseCategoryOption[]>>;
  setExpenseCategoryInput: React.Dispatch<React.SetStateAction<ExpenseCategory>>;
  expenseCategoryInput: ExpenseCategory;
  newExpenseCategoryLabelInput: string;
  setNewExpenseCategoryLabelInput: React.Dispatch<React.SetStateAction<string>>;
  setExpenseDescriptionInput: React.Dispatch<React.SetStateAction<string>>;
  expenseDescriptionInput: string;
  setExpenseAmountInput: React.Dispatch<React.SetStateAction<string>>;
  expenseAmountInput: string;
  setExpenseNoteInput: React.Dispatch<React.SetStateAction<string>>;
  expenseNoteInput: string;
  setExpenseImageLocalUri: React.Dispatch<React.SetStateAction<string | null>>;
  expenseImageLocalUri: string | null;
  isPickingExpenseImage: boolean;
  setIsPickingExpenseImage: React.Dispatch<React.SetStateAction<boolean>>;
  authToken: string;
  isAdmin: boolean;
  isCashier: boolean;
  canManageExpenses: boolean;
  assignedStoreId: string | null;
  settlementCycleStartClosureId: string | null;
  effectiveExpenseCategoryOptions: ExpenseCategoryOption[];
  markExpenseSynced: (referenceId: string) => void;
  enqueueJob: (job: SyncJob) => void;
  refreshExpensesData: () => Promise<boolean>;
}

export function useExpenseActions(input: UseExpenseActionsInput) {
  const {
    session, setActiveScreen, isOnline, setStatusMessage, selectedStoreId, setExpenses, expenses, 
    setSelectedExpenseDetails, selectedExpenseDetails, setExpenseEditingId, expenseEditingId, 
    setExpenseDateInput, expenseDateInput, setExpenseCategoryOptions, setExpenseCategoryInput, 
    expenseCategoryInput, newExpenseCategoryLabelInput, setNewExpenseCategoryLabelInput, 
    setExpenseDescriptionInput, expenseDescriptionInput, setExpenseAmountInput, expenseAmountInput, 
    setExpenseNoteInput, expenseNoteInput, setExpenseImageLocalUri, expenseImageLocalUri, 
    isPickingExpenseImage, setIsPickingExpenseImage, authToken, isAdmin, isCashier, canManageExpenses, 
    assignedStoreId, settlementCycleStartClosureId, effectiveExpenseCategoryOptions, markExpenseSynced, 
    enqueueJob, refreshExpensesData, 
  } = input;

  const resetExpenseForm = () => {
    setExpenseEditingId(null);
    setExpenseDateInput(toIsoDateOnly(new Date()));
    setExpenseCategoryInput(effectiveExpenseCategoryOptions[0]?.value ?? 'OTHER');
    setExpenseDescriptionInput('');
    setExpenseAmountInput('');
    setExpenseNoteInput('');
    setExpenseImageLocalUri(null);
  };

  const pickExpenseImage = async () => {
    if (isPickingExpenseImage) {
      return;
    }

    setIsPickingExpenseImage(true);
    try {
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) {
        setStatusMessage('يجب منح صلاحية الوصول للصور لإرفاق صورة المصروف.');
        return;
      }

      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: true,
        quality: 0.75,
      });

      if (result.canceled || !result.assets[0]?.uri) {
        return;
      }

      setExpenseImageLocalUri(result.assets[0].uri);
      setStatusMessage('تم اختيار صورة المصروف.');
    } catch {
      setStatusMessage('تعذر اختيار الصورة حالياً.');
    } finally {
      setIsPickingExpenseImage(false);
    }
  };

  const clearExpenseImage = () => {
    setExpenseImageLocalUri(null);
    setStatusMessage('تم حذف صورة المصروف من النموذج.');
  };

  const addExpenseCategoryOption = () => {
    if (!isAdmin) {
      setStatusMessage('إضافة أنواع المصاريف متاحة للأدمن فقط.');
      return;
    }

    const label = newExpenseCategoryLabelInput.trim();
    if (!label) {
      setStatusMessage('اكتب اسم نوع المصروف أولاً.');
      return;
    }

    const existing = effectiveExpenseCategoryOptions.find((option) => {
      const normalizedOptionValue = normalizeExpenseCategoryValue(option.value).toLowerCase();
      const normalizedOptionLabel = option.label.trim().toLowerCase();
      const normalizedInput = normalizeExpenseCategoryValue(label).toLowerCase();
      return normalizedOptionValue === normalizedInput || normalizedOptionLabel === normalizedInput;
    });

    if (existing) {
      setExpenseCategoryInput(existing.value);
      setNewExpenseCategoryLabelInput('');
      setStatusMessage(`نوع المصروف "${existing.label}" موجود مسبقاً.`);
      return;
    }

    const nextOption: ExpenseCategoryOption = {
      value: label,
      label,
    };

    setExpenseCategoryOptions((previous) => mergeExpenseCategoryOptions([...previous, nextOption]));
    setExpenseCategoryInput(nextOption.value);
    setNewExpenseCategoryLabelInput('');
    setStatusMessage(`تمت إضافة نوع مصروف جديد: ${label}.`);
  };

  const beginExpenseEdit = (item: ExpenseRow) => {
    setSelectedExpenseDetails(null);
    setExpenseEditingId(item.clientExpenseId);
    setExpenseDateInput(item.expenseDate);
    setExpenseCategoryInput(item.category);
    setExpenseDescriptionInput(item.description);
    setExpenseAmountInput(String(item.amount));
    setExpenseNoteInput(item.note ?? '');
    setExpenseImageLocalUri(item.localImageUri ?? item.imageUrl ?? null);
    setActiveScreen('expenses');
  };

  const saveExpense = async () => {
    if (!session) {
      setStatusMessage('سجّل الدخول أولاً.');
      return;
    }

    if (!canManageExpenses) {
      setStatusMessage('وضع القراءة فقط: إضافة المصاريف متاحة للكاشير أو الأدمن فقط.');
      return;
    }

    const effectiveStoreId = isCashier ? assignedStoreId ?? '' : selectedStoreId;
    if (!effectiveStoreId) {
      setStatusMessage('اختر المحل أولاً.');
      return;
    }

    if (!expenseDescriptionInput.trim()) {
      setStatusMessage('أدخل وصف المصروف.');
      return;
    }

    const amount = parseNumberInput(expenseAmountInput);
    if (amount <= 0) {
      setStatusMessage('أدخل مبلغاً صحيحاً.');
      return;
    }

    const expenseCategoryValue = normalizeExpenseCategoryValue(expenseCategoryInput) || 'OTHER';
    const now = new Date().toISOString();
    const trimmedNote = expenseNoteInput.trim() || undefined;
    const imagePreviewUri = expenseImageLocalUri?.trim() || '';

    if (!expenseEditingId) {
      const clientExpenseId = makeId('exp');
      const persistedLocalImageUri =
        imagePreviewUri && !isRemoteUri(imagePreviewUri)
          ? await persistExpenseImageLocally(imagePreviewUri, clientExpenseId)
          : undefined;

      const payload: CreateExpensePayload = {
        clientExpenseId,
        storeId: effectiveStoreId,
        expenseDate: expenseDateInput,
        ...(settlementCycleStartClosureId
          ? { cycleStartClosureId: settlementCycleStartClosureId }
          : {}),
        category: expenseCategoryValue,
        description: expenseDescriptionInput.trim(),
        amount,
        imageUrl: imagePreviewUri && isRemoteUri(imagePreviewUri) ? imagePreviewUri : undefined,
        note: trimmedNote,
        syncedAt: now,
      };

      const localRecord: LocalExpense = {
        ...payload,
        localImageUri: persistedLocalImageUri,
        synced: false,
        createdLocallyAt: now,
        updatedLocallyAt: now,
      };

      setExpenses((previous) => {
        const next = [localRecord, ...previous];
        void saveArray(STORAGE_KEYS.expenses, next);
        return next;
      });

      const syncJob: SyncJob = {
        id: makeId('job'),
        referenceId: clientExpenseId,
        retries: 0,
        createdAt: now,
        entity: 'EXPENSE',
        action: 'CREATE',
        payload,
      };

      if (isOnline && authToken) {
        try {
          let payloadToSend = payload;
          if (localRecord.localImageUri) {
            const uploadedImageUrl = await uploadExpenseImageToCloudinary(
              authToken,
              localRecord.localImageUri,
            );
            payloadToSend = { ...payloadToSend, imageUrl: uploadedImageUrl };
            setExpenses((previous) => {
              const next = previous.map((item) =>
                item.clientExpenseId === clientExpenseId
                  ? { ...item, imageUrl: uploadedImageUrl }
                  : item,
              );
              void saveArray(STORAGE_KEYS.expenses, next);
              return next;
            });
          }

          await postExpense(authToken, payloadToSend);
          markExpenseSynced(clientExpenseId);
          void refreshExpensesData();
          setStatusMessage('تم حفظ المصروف في السيرفر.');
        } catch {
          enqueueJob(syncJob);
          setStatusMessage('تم حفظ المصروف محلياً بانتظار المزامنة.');
        }
      } else {
        enqueueJob(syncJob);
        setStatusMessage('تم حفظ المصروف محلياً بانتظار المزامنة.');
      }

      resetExpenseForm();
      return;
    }

    const existingLocalRecord = expenses.find((item) => item.clientExpenseId === expenseEditingId);
    const persistedLocalImageUri =
      imagePreviewUri && !isRemoteUri(imagePreviewUri)
        ? await persistExpenseImageLocally(imagePreviewUri, expenseEditingId)
        : undefined;

    const hasNewLocalImage = Boolean(persistedLocalImageUri);
    const updatePayload: UpdateExpensePayload = {
      expenseDate: expenseDateInput,
      category: expenseCategoryValue,
      description: expenseDescriptionInput.trim(),
      amount,
      imageUrl:
        imagePreviewUri && isRemoteUri(imagePreviewUri)
          ? imagePreviewUri
          : hasNewLocalImage
            ? undefined
            : existingLocalRecord?.imageUrl,
      note: trimmedNote,
      syncedAt: now,
    };

    setExpenses((previous) => {
      const next = previous.map((item) =>
        item.clientExpenseId === expenseEditingId
          ? {
              ...item,
              ...updatePayload,
              localImageUri: persistedLocalImageUri,
              synced: false,
              updatedLocallyAt: now,
            }
          : item,
      );
      void saveArray(STORAGE_KEYS.expenses, next);
      return next;
    });

    const syncJob: SyncJob = {
      id: makeId('job'),
      referenceId: expenseEditingId,
      retries: 0,
      createdAt: now,
      entity: 'EXPENSE',
      action: 'UPDATE',
      payload: { ...updatePayload, storeId: effectiveStoreId },
    };

    if (isOnline && authToken) {
      try {
        let payloadToSend = updatePayload;
        if (persistedLocalImageUri) {
          const uploadedImageUrl = await uploadExpenseImageToCloudinary(
            authToken,
            persistedLocalImageUri,
          );
          payloadToSend = { ...payloadToSend, imageUrl: uploadedImageUrl };
          setExpenses((previous) => {
            const next = previous.map((item) =>
              item.clientExpenseId === expenseEditingId
                ? { ...item, imageUrl: uploadedImageUrl }
                : item,
            );
            void saveArray(STORAGE_KEYS.expenses, next);
            return next;
          });
        }

        await patchExpense(authToken, expenseEditingId, payloadToSend);
        markExpenseSynced(expenseEditingId);
        void refreshExpensesData();
        setStatusMessage('تم تحديث المصروف على السيرفر.');
      } catch {
        enqueueJob(syncJob);
        setStatusMessage('تم تحديث المصروف محلياً بانتظار المزامنة.');
      }
    } else {
      enqueueJob(syncJob);
      setStatusMessage('تم تحديث المصروف محلياً بانتظار المزامنة.');
    }

    resetExpenseForm();
  };

  const deleteExpenseRecord = async (clientExpenseId: string) => {
    if (!canManageExpenses) {
      setStatusMessage('وضع القراءة فقط: حذف المصاريف متاح للكاشير أو الأدمن فقط.');
      return;
    }

    const now = new Date().toISOString();
    const existingExpense = expenses.find(
      (item) => item.clientExpenseId === clientExpenseId,
    );
    if (selectedExpenseDetails?.clientExpenseId === clientExpenseId) {
      setSelectedExpenseDetails(null);
    }
    setExpenses((previous) => {
      const next = previous.filter((item) => item.clientExpenseId !== clientExpenseId);
      void saveArray(STORAGE_KEYS.expenses, next);
      return next;
    });

    const syncJob: SyncJob = {
      id: makeId('job'),
      referenceId: clientExpenseId,
      retries: 0,
      createdAt: now,
      entity: 'EXPENSE',
      action: 'DELETE',
      payload: { clientExpenseId, storeId: existingExpense?.storeId },
    };

    if (isOnline && authToken) {
      try {
        await deleteExpense(authToken, clientExpenseId);
        void refreshExpensesData();
        setStatusMessage('تم حذف المصروف من السيرفر.');
        return;
      } catch {
        enqueueJob(syncJob);
        setStatusMessage('تم حذف المصروف محلياً بانتظار المزامنة.');
        return;
      }
    }

    enqueueJob(syncJob);
    setStatusMessage('تم حذف المصروف محلياً بانتظار المزامنة.');
  };

  return {
    resetExpenseForm, pickExpenseImage, clearExpenseImage, addExpenseCategoryOption, beginExpenseEdit, 
    saveExpense, deleteExpenseRecord, 
  };
}
