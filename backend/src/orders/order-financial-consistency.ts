export interface OrderFinancialInput {
  subtotal: number;
  discount?: number;
  tax?: number;
  total: number;
  items: ReadonlyArray<{ lineTotal: number }>;
}

export type OrderFinancialIssue =
  | 'INVALID_OR_UNSAFE_AMOUNT'
  | 'SUBTOTAL_MISMATCH'
  | 'TOTAL_MISMATCH';

function toMinorUnits(value: number): number | undefined {
  if (!Number.isFinite(value) || value < 0) return undefined;
  const minor = Math.round(value * 100);
  if (!Number.isSafeInteger(minor)) return undefined;
  return minor;
}

/**
 * Check internal arithmetic, not catalog pricing.
 * Offline sales and fixed-amount/manual items may legitimately differ from current catalog prices.
 * Never rewrite the submitted amounts here.
 */
export function checkOrderFinancialConsistency(
  input: OrderFinancialInput,
): OrderFinancialIssue[] {
  const subtotal = toMinorUnits(input.subtotal);
  const discount = toMinorUnits(input.discount ?? 0);
  const tax = toMinorUnits(input.tax ?? 0);
  const total = toMinorUnits(input.total);
  if (subtotal === undefined || discount === undefined ||
      tax === undefined || total === undefined) {
    return ['INVALID_OR_UNSAFE_AMOUNT'];
  }

  let sum = 0;
  for (const item of input.items) {
    const line = toMinorUnits(item.lineTotal);
    if (line === undefined || !Number.isSafeInteger(sum + line)) {
      return ['INVALID_OR_UNSAFE_AMOUNT'];
    }
    sum += line;
  }
  const expectedTotal = Math.max(subtotal - discount, 0) + tax;
  if (!Number.isSafeInteger(expectedTotal)) return ['INVALID_OR_UNSAFE_AMOUNT'];
  const issues: OrderFinancialIssue[] = [];
  if (subtotal !== sum) issues.push('SUBTOTAL_MISMATCH');
  if (total !== expectedTotal) issues.push('TOTAL_MISMATCH');
  return issues;
}
