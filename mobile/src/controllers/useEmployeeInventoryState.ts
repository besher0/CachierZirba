import { useState } from "react";
import { Employee, EmployeeAbsenceEntry, EmployeeWithdrawalEntry } from "../types";
import { toIsoDateOnly } from "../support/appSupport";
import { DEFAULT_PAYROLL_WEEK_START_DAY } from "./controllerShared";

export function useEmployeeInventoryState() {
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [employeeAbsences, setEmployeeAbsences] = useState<
    EmployeeAbsenceEntry[]
  >([]);
  const [employeeWithdrawals, setEmployeeWithdrawals] = useState<
    EmployeeWithdrawalEntry[]
  >([]);
  const [employeeNameInput, setEmployeeNameInput] = useState("");
  const [employeeWeeklySalaryInput, setEmployeeWeeklySalaryInput] =
    useState("");
  const [employeePayrollWeekStartDayInput, setEmployeePayrollWeekStartDayInput] =
    useState(DEFAULT_PAYROLL_WEEK_START_DAY);
  const [employeeEditingId, setEmployeeEditingId] = useState<string | null>(
    null,
  );
  const [absenceEmployeeIdInput, setAbsenceEmployeeIdInput] = useState("");
  const [absenceDateInput, setAbsenceDateInput] = useState(
    toIsoDateOnly(new Date()),
  );
  const [absenceNoteInput, setAbsenceNoteInput] = useState("");
  const [withdrawalEmployeeIdInput, setWithdrawalEmployeeIdInput] =
    useState("");
  const [withdrawalDateInput, setWithdrawalDateInput] = useState(
    toIsoDateOnly(new Date()),
  );
  const [withdrawalAmountInput, setWithdrawalAmountInput] = useState("");
  const [withdrawalNoteInput, setWithdrawalNoteInput] = useState("");
  const [settlementActualInputs, setSettlementActualInputs] = useState<
    Record<string, string>
  >({});
  const [selectedInventoryDestructionProductId, setSelectedInventoryDestructionProductId] =
    useState("");
  const [inventoryDestructionQuantityInput, setInventoryDestructionQuantityInput] =
    useState("");
  const [inventoryDestructionNoteInput, setInventoryDestructionNoteInput] =
    useState("");
  const [inventoryDestructionInputs, setInventoryDestructionInputs] = useState<
    Record<string, string>
  >({});
  const [inventoryDestructionNoteInputs, setInventoryDestructionNoteInputs] =
    useState<Record<string, string>>({});

  return {
    employees, setEmployees, employeeAbsences, setEmployeeAbsences, employeeWithdrawals, 
    setEmployeeWithdrawals, setEmployeeNameInput, employeeNameInput, setEmployeeWeeklySalaryInput, 
    employeeWeeklySalaryInput, setEmployeePayrollWeekStartDayInput, employeePayrollWeekStartDayInput, 
    setEmployeeEditingId, employeeEditingId, setAbsenceEmployeeIdInput, absenceEmployeeIdInput, 
    absenceDateInput, setAbsenceDateInput, absenceNoteInput, setAbsenceNoteInput, 
    setWithdrawalEmployeeIdInput, withdrawalEmployeeIdInput, withdrawalDateInput, 
    setWithdrawalDateInput, withdrawalAmountInput, setWithdrawalAmountInput, withdrawalNoteInput, 
    setWithdrawalNoteInput, settlementActualInputs, setSettlementActualInputs, 
    setSelectedInventoryDestructionProductId, selectedInventoryDestructionProductId, 
    setInventoryDestructionQuantityInput, inventoryDestructionQuantityInput, 
    setInventoryDestructionNoteInput, inventoryDestructionNoteInput, setInventoryDestructionInputs, 
    inventoryDestructionInputs, setInventoryDestructionNoteInputs, inventoryDestructionNoteInputs, 
  };
}
