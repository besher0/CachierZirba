import { useState } from "react";
import { DEFAULT_EXPENSE_CATEGORY_OPTIONS } from "../config";
import { ExpenseCategory } from "../types";
import { ExpenseCategoryOption, toIsoDateOnly } from "../support/appSupport";

export function useExpenseFormState() {
  const [expenseEditingId, setExpenseEditingId] = useState<string | null>(null);
  const [expenseDateInput, setExpenseDateInput] = useState(
    toIsoDateOnly(new Date()),
  );
  const [expenseCategoryOptions, setExpenseCategoryOptions] = useState<
    ExpenseCategoryOption[]
  >(DEFAULT_EXPENSE_CATEGORY_OPTIONS);
  const [expenseCategoryInput, setExpenseCategoryInput] =
    useState<ExpenseCategory>("CLEANING");
  const [newExpenseCategoryLabelInput, setNewExpenseCategoryLabelInput] =
    useState("");
  const [expenseDescriptionInput, setExpenseDescriptionInput] = useState("");
  const [expenseAmountInput, setExpenseAmountInput] = useState("");
  const [expenseNoteInput, setExpenseNoteInput] = useState("");
  const [expenseImageLocalUri, setExpenseImageLocalUri] = useState<
    string | null
  >(null);
  const [isPickingExpenseImage, setIsPickingExpenseImage] = useState(false);
  const [expenseFilterCategory, setExpenseFilterCategory] = useState<
    "ALL" | ExpenseCategory
  >("ALL");
  const [expenseFilterFrom, setExpenseFilterFrom] = useState("");
  const [expenseFilterTo, setExpenseFilterTo] = useState("");
  const [expenseFilterText, setExpenseFilterText] = useState("");

  return {
    setExpenseEditingId, expenseEditingId, setExpenseDateInput, expenseDateInput, 
    expenseCategoryOptions, setExpenseCategoryOptions, expenseCategoryInput, setExpenseCategoryInput, 
    newExpenseCategoryLabelInput, setNewExpenseCategoryLabelInput, setExpenseDescriptionInput, 
    expenseDescriptionInput, setExpenseAmountInput, expenseAmountInput, setExpenseNoteInput, 
    expenseNoteInput, setExpenseImageLocalUri, expenseImageLocalUri, isPickingExpenseImage, 
    setIsPickingExpenseImage, expenseFilterCategory, setExpenseFilterCategory, expenseFilterFrom, 
    setExpenseFilterFrom, expenseFilterTo, setExpenseFilterTo, expenseFilterText, setExpenseFilterText, 
  };
}
