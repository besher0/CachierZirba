import { CreateEmployeePayload, Employee, EmployeeAbsenceEntry, EmployeeWithdrawalEntry, SyncJob, UpdateEmployeePayload } from "../types";
import { dateFromIsoOnly, getWeekEndFromStart, getWeekStartForDay, makeId, normalizePayrollWeekStartDay, normalizeProductKey, parseNumberInput, toIsoDateOnly } from "../support/appSupport";
import { DEFAULT_PAYROLL_WEEK_START_DAY } from "./controllerShared";

interface UseEmployeeActionsInput {
  setStatusMessage: React.Dispatch<React.SetStateAction<string>>;
  selectedStoreId: string;
  employees: Employee[];
  setEmployees: React.Dispatch<React.SetStateAction<Employee[]>>;
  employeeAbsences: EmployeeAbsenceEntry[];
  setEmployeeAbsences: React.Dispatch<React.SetStateAction<EmployeeAbsenceEntry[]>>;
  setEmployeeWithdrawals: React.Dispatch<React.SetStateAction<EmployeeWithdrawalEntry[]>>;
  employeeWithdrawals: EmployeeWithdrawalEntry[];
  setEmployeeNameInput: React.Dispatch<React.SetStateAction<string>>;
  employeeNameInput: string;
  setEmployeeWeeklySalaryInput: React.Dispatch<React.SetStateAction<string>>;
  employeeWeeklySalaryInput: string;
  setEmployeePayrollWeekStartDayInput: React.Dispatch<React.SetStateAction<number>>;
  employeePayrollWeekStartDayInput: number;
  setEmployeeEditingId: React.Dispatch<React.SetStateAction<string | null>>;
  employeeEditingId: string | null;
  setAbsenceEmployeeIdInput: React.Dispatch<React.SetStateAction<string>>;
  absenceEmployeeIdInput: string;
  absenceDateInput: string;
  absenceNoteInput: string;
  setAbsenceNoteInput: React.Dispatch<React.SetStateAction<string>>;
  setWithdrawalEmployeeIdInput: React.Dispatch<React.SetStateAction<string>>;
  withdrawalEmployeeIdInput: string;
  withdrawalDateInput: string;
  withdrawalAmountInput: string;
  setWithdrawalAmountInput: React.Dispatch<React.SetStateAction<string>>;
  withdrawalNoteInput: string;
  setWithdrawalNoteInput: React.Dispatch<React.SetStateAction<string>>;
  isCashier: boolean;
  canManageInventory: boolean;
  assignedStoreId: string | null;
  selectedStoreEmployees: Employee[];
  todayDate: string;
  enqueueJob: (job: SyncJob) => void;
}

export function useEmployeeActions(input: UseEmployeeActionsInput) {
  const {
    setStatusMessage, selectedStoreId, employees, setEmployees, employeeAbsences, setEmployeeAbsences, 
    setEmployeeWithdrawals, employeeWithdrawals, setEmployeeNameInput, employeeNameInput, 
    setEmployeeWeeklySalaryInput, employeeWeeklySalaryInput, setEmployeePayrollWeekStartDayInput, 
    employeePayrollWeekStartDayInput, setEmployeeEditingId, employeeEditingId, 
    setAbsenceEmployeeIdInput, absenceEmployeeIdInput, absenceDateInput, absenceNoteInput, 
    setAbsenceNoteInput, setWithdrawalEmployeeIdInput, withdrawalEmployeeIdInput, withdrawalDateInput, 
    withdrawalAmountInput, setWithdrawalAmountInput, withdrawalNoteInput, setWithdrawalNoteInput, 
    isCashier, canManageInventory, assignedStoreId, selectedStoreEmployees, todayDate, enqueueJob, 
  } = input;

  const resetEmployeeForm = () => {
    setEmployeeEditingId(null);
    setEmployeeNameInput("");
    setEmployeeWeeklySalaryInput("");
    setEmployeePayrollWeekStartDayInput(DEFAULT_PAYROLL_WEEK_START_DAY);
  };

  const beginEmployeeEdit = (employeeId: string) => {
    if (!canManageInventory) {
      setStatusMessage("وضع القراءة فقط: تعديل الموظفين متاح للكاشير أو الأدمن فقط.");
      return;
    }

    const employee = employees.find((item) => item.id === employeeId);
    if (!employee) {
      setStatusMessage("تعذر إيجاد الموظف المطلوب تعديله.");
      return;
    }

    setEmployeeEditingId(employee.id);
    setEmployeeNameInput(employee.name);
    setEmployeeWeeklySalaryInput(String(employee.weeklySalary));
    setEmployeePayrollWeekStartDayInput(
      normalizePayrollWeekStartDay(employee.payrollWeekStartDay),
    );
    setStatusMessage(`تعديل راتب ${employee.name}.`);
  };

  const addEmployeeDefinition = () => {
    if (!canManageInventory) {
      setStatusMessage('وضع القراءة فقط: إدارة الموظفين متاحة للكاشير أو الأدمن فقط.');
      return;
    }

    const effectiveStoreId = isCashier ? assignedStoreId ?? '' : selectedStoreId;
    if (!effectiveStoreId) {
      setStatusMessage('اختر الفرع أولاً.');
      return;
    }

    const name = employeeNameInput.trim();
    if (!name) {
      setStatusMessage('أدخل اسم الموظف.');
      return;
    }

    const weeklySalary = parseNumberInput(employeeWeeklySalaryInput);
    if (weeklySalary <= 0) {
      setStatusMessage('أدخل راتب أسبوعي صحيح.');
      return;
    }

    const payrollWeekStartDay = normalizePayrollWeekStartDay(
      employeePayrollWeekStartDayInput,
    );
    const isEditing = Boolean(employeeEditingId);
    const existingEmployee = isEditing
      ? employees.find((item) => item.id === employeeEditingId)
      : null;
    if (isEditing && !existingEmployee) {
      setStatusMessage("تعذر إيجاد الموظف المطلوب تعديله.");
      return;
    }

    const exists = employees.some(
      (item) =>
        item.storeId === effectiveStoreId &&
        item.id !== employeeEditingId &&
        normalizeProductKey(item.name) === normalizeProductKey(name) &&
        item.isActive,
    );
    if (exists) {
      setStatusMessage('الموظف موجود مسبقاً في هذا الفرع.');
      return;
    }

    const now = new Date().toISOString();
    const employeeId = existingEmployee?.id ?? makeId('emp');
    const employee: Employee = {
      id: employeeId,
      storeId: effectiveStoreId,
      name,
      weeklySalary,
      payrollWeekStartDay,
      isActive: existingEmployee?.isActive ?? true,
      createdAt: existingEmployee?.createdAt ?? now,
      updatedAt: now,
      synced: false,
    };

    setEmployees((previous) => {
      const next = isEditing
        ? previous.map((item) => (item.id === employee.id ? employee : item))
        : [...previous, employee];
      return next.sort((a, b) => a.name.localeCompare(b.name, 'ar'));
    });

    const createPayload: CreateEmployeePayload = {
      clientEmployeeId: employee.id,
      storeId: employee.storeId,
      name: employee.name,
      weeklySalary: employee.weeklySalary,
      payrollWeekStartDay: employee.payrollWeekStartDay,
      isActive: employee.isActive,
      syncedAt: now,
    };
    const updatePayload: UpdateEmployeePayload = {
      name: employee.name,
      weeklySalary: employee.weeklySalary,
      payrollWeekStartDay: employee.payrollWeekStartDay,
      isActive: employee.isActive,
      syncedAt: now,
    };

    const syncJob: SyncJob = isEditing
      ? {
          id: makeId('job'),
          referenceId: employee.id,
          retries: 0,
          createdAt: now,
          entity: 'EMPLOYEE',
          action: 'UPDATE',
          payload: { ...updatePayload, storeId: employee.storeId },
        }
      : {
          id: makeId('job'),
          referenceId: employee.id,
          retries: 0,
          createdAt: now,
          entity: 'EMPLOYEE',
          action: 'CREATE',
          payload: createPayload,
        };

    enqueueJob(syncJob);
    resetEmployeeForm();
    if (!isEditing) {
      setAbsenceEmployeeIdInput((previous) => previous || employee.id);
      setWithdrawalEmployeeIdInput((previous) => previous || employee.id);
    }
    setStatusMessage(
      isEditing
        ? `تم تعديل راتب الموظف ${name}.`
        : `تمت إضافة الموظف ${name}.`,
    );
  };

  const addEmployeeAbsence = () => {
    if (!canManageInventory) {
      setStatusMessage('وضع القراءة فقط: إدارة الغياب متاحة للكاشير أو الأدمن فقط.');
      return;
    }

    const effectiveStoreId = isCashier ? assignedStoreId ?? '' : selectedStoreId;
    if (!effectiveStoreId) {
      setStatusMessage('اختر الفرع أولاً.');
      return;
    }

    if (!absenceEmployeeIdInput) {
      setStatusMessage('اختر الموظف أولاً.');
      return;
    }

    if (!absenceDateInput) {
      setStatusMessage('أدخل تاريخ الغياب.');
      return;
    }

    if (
      !/^\d{4}-\d{2}-\d{2}$/.test(absenceDateInput) ||
      toIsoDateOnly(dateFromIsoOnly(absenceDateInput)) !== absenceDateInput
    ) {
      setStatusMessage('أدخل تاريخ غياب صحيح بصيغة YYYY-MM-DD.');
      return;
    }

    const duplicate = employeeAbsences.some(
      (item) => item.employeeId === absenceEmployeeIdInput && item.absenceDate === absenceDateInput,
    );
    if (duplicate) {
      setStatusMessage('هذا الغياب مسجل مسبقاً.');
      return;
    }

    const now = new Date().toISOString();
    const nextEntry: EmployeeAbsenceEntry = {
      id: makeId('abs'),
      employeeId: absenceEmployeeIdInput,
      storeId: effectiveStoreId,
      absenceDate: absenceDateInput,
      note: absenceNoteInput.trim() || undefined,
      createdAt: now,
      synced: false,
    };

    setEmployeeAbsences((previous) => [nextEntry, ...previous]);
    enqueueJob({
      id: makeId('job'),
      referenceId: nextEntry.id,
      retries: 0,
      createdAt: now,
      entity: 'EMPLOYEE_ABSENCE',
      action: 'CREATE',
      payload: {
        clientAbsenceId: nextEntry.id,
        employeeClientId: nextEntry.employeeId,
        storeId: nextEntry.storeId,
        absenceDate: nextEntry.absenceDate,
        note: nextEntry.note,
        syncedAt: now,
      },
    });
    setAbsenceNoteInput('');
    const absenceEmployee = selectedStoreEmployees.find(
      (item) => item.id === absenceEmployeeIdInput,
    );
    const absenceWeekStartDate = getWeekStartForDay(
      todayDate,
      normalizePayrollWeekStartDay(absenceEmployee?.payrollWeekStartDay),
    );
    const absenceWeekEndDate = getWeekEndFromStart(absenceWeekStartDate);
    const weekStartDate = absenceWeekStartDate;
    const weekEndDate = absenceWeekEndDate;
    setStatusMessage(
      absenceDateInput >= absenceWeekStartDate &&
        absenceDateInput <= absenceWeekEndDate
        ? 'تم تسجيل الغياب وتحديث المستحق.'
        : `تم تسجيل الغياب، لكنه خارج أسبوع الحساب ${weekStartDate} إلى ${weekEndDate}.`,
    );
  };

  const addEmployeeWithdrawal = () => {
    if (!canManageInventory) {
      setStatusMessage('وضع القراءة فقط: إدارة السحوبات متاحة للكاشير أو الأدمن فقط.');
      return;
    }

    const effectiveStoreId = isCashier ? assignedStoreId ?? '' : selectedStoreId;
    if (!effectiveStoreId) {
      setStatusMessage('اختر الفرع أولاً.');
      return;
    }

    if (!withdrawalEmployeeIdInput) {
      setStatusMessage('اختر الموظف أولاً.');
      return;
    }

    if (!withdrawalDateInput) {
      setStatusMessage('أدخل تاريخ السحبة.');
      return;
    }

    if (
      !/^\d{4}-\d{2}-\d{2}$/.test(withdrawalDateInput) ||
      toIsoDateOnly(dateFromIsoOnly(withdrawalDateInput)) !==
        withdrawalDateInput
    ) {
      setStatusMessage('أدخل تاريخ سحبة صحيح بصيغة YYYY-MM-DD.');
      return;
    }

    const amount = parseNumberInput(withdrawalAmountInput);
    if (amount <= 0) {
      setStatusMessage('أدخل مبلغ سحبة صحيح.');
      return;
    }

    const now = new Date().toISOString();
    const nextEntry: EmployeeWithdrawalEntry = {
      id: makeId('wd'),
      employeeId: withdrawalEmployeeIdInput,
      storeId: effectiveStoreId,
      amount,
      withdrawalDate: withdrawalDateInput,
      note: withdrawalNoteInput.trim() || undefined,
      createdAt: now,
      synced: false,
    };

    setEmployeeWithdrawals((previous) => [nextEntry, ...previous]);
    enqueueJob({
      id: makeId('job'),
      referenceId: nextEntry.id,
      retries: 0,
      createdAt: now,
      entity: 'EMPLOYEE_WITHDRAWAL',
      action: 'CREATE',
      payload: {
        clientWithdrawalId: nextEntry.id,
        employeeClientId: nextEntry.employeeId,
        storeId: nextEntry.storeId,
        amount: nextEntry.amount,
        withdrawalDate: nextEntry.withdrawalDate,
        note: nextEntry.note,
        syncedAt: now,
      },
    });
    setWithdrawalAmountInput('');
    setWithdrawalNoteInput('');
    const withdrawalEmployee = selectedStoreEmployees.find(
      (item) => item.id === withdrawalEmployeeIdInput,
    );
    const withdrawalWeekStartDate = getWeekStartForDay(
      todayDate,
      normalizePayrollWeekStartDay(withdrawalEmployee?.payrollWeekStartDay),
    );
    const withdrawalWeekEndDate = getWeekEndFromStart(withdrawalWeekStartDate);
    const weekStartDate = withdrawalWeekStartDate;
    const weekEndDate = withdrawalWeekEndDate;
    setStatusMessage(
      withdrawalDateInput >= weekStartDate &&
        withdrawalDateInput <= weekEndDate
        ? 'تم تسجيل السحبة وتحديث المستحق النهائي.'
        : `تم تسجيل السحبة، لكنها خارج أسبوع الحساب ${weekStartDate} إلى ${weekEndDate}.`,
    );
  };

  const removeEmployeeAbsence = (entryId: string) => {
    if (!canManageInventory) {
      return;
    }

    const entry = employeeAbsences.find((item) => item.id === entryId);
    setEmployeeAbsences((previous) => previous.filter((item) => item.id !== entryId));
    if (entry) {
      enqueueJob({
        id: makeId('job'),
        referenceId: entryId,
        retries: 0,
        createdAt: new Date().toISOString(),
        entity: 'EMPLOYEE_ABSENCE',
        action: 'DELETE',
        payload: { clientAbsenceId: entryId, storeId: entry.storeId },
      });
    }
    setStatusMessage('تم حذف قيد الغياب.');
  };

  const removeEmployeeWithdrawal = (entryId: string) => {
    if (!canManageInventory) {
      return;
    }

    const entry = employeeWithdrawals.find((item) => item.id === entryId);
    setEmployeeWithdrawals((previous) => previous.filter((item) => item.id !== entryId));
    if (entry) {
      enqueueJob({
        id: makeId('job'),
        referenceId: entryId,
        retries: 0,
        createdAt: new Date().toISOString(),
        entity: 'EMPLOYEE_WITHDRAWAL',
        action: 'DELETE',
        payload: { clientWithdrawalId: entryId, storeId: entry.storeId },
      });
    }
    setStatusMessage('تم حذف قيد السحبة.');
  };

  return {
    resetEmployeeForm, beginEmployeeEdit, addEmployeeDefinition, addEmployeeAbsence, 
    addEmployeeWithdrawal, removeEmployeeAbsence, removeEmployeeWithdrawal, 
  };
}
