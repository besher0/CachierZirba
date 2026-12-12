import type { ExpenseCategory } from "../types";
import type { ExpenseRow } from "../support/appSupport";

/** Preserve the existing cycle boundary: strictly after the preceding close. */
export function isSettlementCycleRecord(
  recordDate: string,
  occurredAt: string,
  cycleStartIso: string | null,
  todayDate: string,
  nowIso = new Date().toISOString(),
): boolean {
  const parsed = occurredAt ? new Date(occurredAt) : null;
  const normalized = parsed && !Number.isNaN(parsed.getTime()) ? parsed.toISOString() : null;
  if (!cycleStartIso) {
    return normalized ? normalized <= nowIso : recordDate <= todayDate;
  }
  return normalized ? normalized > cycleStartIso : recordDate === todayDate;
}

export function isSettlementCycleExpense(
  row: Pick<ExpenseRow, "cycleStartClosureId" | "expenseDate" | "occurredAt">,
  cycleStartClosureId: string | null,
  matchesDate: (recordDate: string, occurredAt: string) => boolean,
): boolean {
  return row.cycleStartClosureId !== undefined
    ? row.cycleStartClosureId === cycleStartClosureId
    : matchesDate(row.expenseDate, row.occurredAt);
}

export function filterExpenseRows<T extends Pick<ExpenseRow, "category" | "expenseDate" | "description">>(
  rows: T[],
  filter: { category: ExpenseCategory | "ALL"; from: string; to: string; text: string },
): T[] {
  return rows.filter(item => {
    if (filter.category !== "ALL" && item.category !== filter.category) return false;
    if (filter.from && item.expenseDate < filter.from) return false;
    if (filter.to && item.expenseDate > filter.to) return false;
    if (filter.text && !item.description.toLowerCase().includes(filter.text.toLowerCase())) return false;
    return true;
  });
}
