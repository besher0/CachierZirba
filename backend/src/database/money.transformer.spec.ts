import { moneyTransformer } from './money.transformer';
describe('moneyTransformer', () => {
  it('preserves numeric API values and nullable amounts', () => {
    expect(moneyTransformer.from('123456789.12')).toBe(123456789.12);
    expect(moneyTransformer.from(null)).toBeNull();
    expect(moneyTransformer.to(0)).toBe(0);
    expect(moneyTransformer.to(undefined)).toBeUndefined();
  });
  it('rejects non-finite and out-of-range values', () => {
    expect(() => moneyTransformer.to(Infinity)).toThrow();
    expect(() => moneyTransformer.to(1e13)).toThrow();
    expect(() => moneyTransformer.from('NaN')).toThrow();
  });
});
