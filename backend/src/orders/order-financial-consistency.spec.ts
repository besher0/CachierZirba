import { checkOrderFinancialConsistency } from './order-financial-consistency';

describe('order financial consistency', () => {
  it('handles decimal arithmetic without floating point equality errors', () => {
    expect(checkOrderFinancialConsistency({
      subtotal: 0.1 + 0.2, discount: 0.1, total: 0.2,
      items: [{ lineTotal: 0.1 }, { lineTotal: 0.2 }],
    })).toEqual([]);
  });
  it('detects an inconsistent subtotal and total', () => {
    expect(checkOrderFinancialConsistency({
      subtotal: 20, discount: 5, total: 18, items: [{ lineTotal: 25 }],
    })).toEqual(['SUBTOTAL_MISMATCH', 'TOTAL_MISMATCH']);
  });
  it('allows the existing zero-floor discount behavior and optional tax', () => {
    expect(checkOrderFinancialConsistency({
      subtotal: 20, discount: 25, tax: 2, total: 2,
      items: [{ lineTotal: 20 }],
    })).toEqual([]);
  });
  it('rejects unsafe and non-finite numeric values', () => {
    expect(checkOrderFinancialConsistency({
      subtotal: Number.MAX_SAFE_INTEGER, total: 0, items: [],
    })).toEqual(['INVALID_OR_UNSAFE_AMOUNT']);
    expect(checkOrderFinancialConsistency({
      subtotal: 20, total: 20, items: [{ lineTotal: Infinity }],
    })).toEqual(['INVALID_OR_UNSAFE_AMOUNT']);
  });
});
