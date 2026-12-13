import type { ValueTransformer } from 'typeorm';

// PostgreSQL returns numeric as text. Preserve the existing number-valued API.
// The 15-digit precision keeps all minor-unit integers within JS safe integer range.
export const moneyTransformer: ValueTransformer = {
  to(value: number | null | undefined): number | null | undefined {
    if (value == null) return value;
    if (!Number.isFinite(value) || Math.abs(value) >= 1e13) {
      throw new RangeError('Monetary amount outside supported range.');
    }
    return value;
  },
  from(value: string | number | null): number | null {
    if (value == null) return null;
    const parsed = Number(value);
    if (!Number.isFinite(parsed)) throw new RangeError('Invalid stored monetary amount.');
    return parsed;
  },
};
