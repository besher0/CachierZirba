import { ConflictException } from '@nestjs/common';
import { assertSameStoreReplay } from './assert-same-store-replay';

describe('assertSameStoreReplay', () => {
  it('returns the original result for a retry in the same store', () => {
    const record = { id: 'existing', storeId: 'store-a' };
    expect(assertSameStoreReplay(record, 'store-a')).toBe(record);
  });
  it('does not disclose another store record on identifier collision', () => {
    expect(() => assertSameStoreReplay({ storeId: 'store-b' }, 'store-a'))
      .toThrow(ConflictException);
  });
});
