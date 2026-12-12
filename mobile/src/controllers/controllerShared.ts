import { ApiError } from "../services/api";
import { CreatePurchasePayload, Employee, LocalPurchase, SyncJob, UpdatePurchasePayload } from "../types";
import { correctLegacyUtcDateOnly, toIsoDateOnlyInTimeZone } from "../utils/businessDate";
import { isClientIdentifierConflict } from "./syncQueuePolicy";
import { dateFromIsoOnly, normalizePayrollWeekStartDay } from "../support/appSupport";

export const MAX_SYNC_JOB_RETRIES = 5;

export const RESOURCE_REFRESH_TTL_MS = 60000;

export const ADMIN_DASHBOARD_ALL_STORES = "__ALL__";

export const ORDER_REFRESH_LIMIT = 200;

export const LIST_REFRESH_LIMIT = 200;

export const SETTLEMENT_CYCLE_PAGE_LIMIT = 500;

export const DEFAULT_ADMIN_PRODUCT_SALES_LOOKBACK_DAYS = 30;

export const DEFAULT_PAYROLL_WEEK_START_DAY = 1;

export const PAYROLL_WEEKDAY_OPTIONS = [
  { value: 0, label: "الأحد" },
  { value: 1, label: "الاثنين" },
  { value: 2, label: "الثلاثاء" },
  { value: 3, label: "الأربعاء" },
  { value: 4, label: "الخميس" },
  { value: 5, label: "الجمعة" },
  { value: 6, label: "السبت" },
] as const;

export type RefreshTimestamps = Record<string, number>;

export interface ActiveScreenRefreshOptions {
  force?: boolean;
  showIndicator?: boolean;
}

export interface DailySettlementRefreshOptions {
  limit?: number;
  offset?: number;
  merge?: boolean;
}

export async function fetchAllListPages<T>(
  fetchPage: (offset: number) => Promise<T[]>,
  limit = SETTLEMENT_CYCLE_PAGE_LIMIT,
): Promise<T[]> {
  const rows: T[] = [];

  for (let offset = 0; ; offset += limit) {
    const page = await fetchPage(offset);
    rows.push(...page);

    if (page.length < limit) {
      return rows;
    }
  }
}

export interface PurchaseHistorySummaryRow {
  key: string;
  productName: string;
  purchaseKind: "SUPPLY" | "TAWASI" | "STOCK_ONLY";
  quantity: number;
  unitCost: number;
  totalCost: number;
  sellPrice: number;
  firstPurchaseDate: string;
  lastPurchaseDate: string;
  periodFrom?: string;
  periodTo?: string;
  periodDaysCount?: number;
  purchaseDatesCount: number;
  synced: boolean;
  pendingCount: number;
}

export function buildPurchaseInvoiceNoteKey(storeId: string, invoiceDate: string): string {
  return `${storeId}:${invoiceDate}`;
}

export function countInclusiveIsoDateDays(from: string, to: string): number {
  const fromTime = dateFromIsoOnly(from).getTime();
  const toTime = dateFromIsoOnly(to).getTime();

  if (
    !Number.isFinite(fromTime) ||
    !Number.isFinite(toTime) ||
    toTime < fromTime
  ) {
    return 0;
  }

  return Math.floor((toTime - fromTime) / 86400000) + 1;
}

export class UnsupportedSyncOperationError extends Error {}

export function isPermanentSyncError(error: unknown): boolean {
  return (
    error instanceof UnsupportedSyncOperationError ||
    (error instanceof ApiError && isClientIdentifierConflict(error.status, error.bodyText)) ||
    (error instanceof ApiError &&
      error.status >= 400 &&
      error.status < 500 &&
      ![401, 403, 404, 408, 409, 429].includes(error.status))
  );
}

export function correctCachedPurchaseDate(item: LocalPurchase): LocalPurchase {
  const purchaseDate = correctLegacyUtcDateOnly(
    item.purchaseDate,
    item.createdLocallyAt || item.syncedAt,
  );

  return purchaseDate === item.purchaseDate
    ? item
    : {
        ...item,
        purchaseDate,
      };
}

export function toBusinessDateFromTimestamp(value: string): string {
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    return value.slice(0, 10);
  }

  return toIsoDateOnlyInTimeZone(parsed);
}

export function correctPurchaseSyncJobDate(job: SyncJob): SyncJob {
  const entity = job.entity ?? job.type;
  const action = job.action ?? "CREATE";
  if (
    entity !== "PURCHASE" ||
    (action !== "CREATE" && action !== "UPDATE")
  ) {
    return job;
  }

  const payload = job.payload as
    | CreatePurchasePayload
    | UpdatePurchasePayload;
  if (!payload.purchaseDate) {
    return job;
  }

  const purchaseDate = correctLegacyUtcDateOnly(
    payload.purchaseDate,
    payload.syncedAt ?? job.createdAt,
  );
  if (purchaseDate === payload.purchaseDate) {
    return job;
  }

  return {
    ...job,
    payload: {
      ...payload,
      purchaseDate,
    },
  } as SyncJob;
}

export function normalizeLocalEmployeePayrollDay(employee: Employee): Employee {
  return {
    ...employee,
    payrollWeekStartDay: normalizePayrollWeekStartDay(
      employee.payrollWeekStartDay,
    ),
  };
}
