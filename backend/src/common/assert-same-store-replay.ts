import { ConflictException } from '@nestjs/common';

/** A replay is idempotent only within the originally requested store. */
export function assertSameStoreReplay<T extends { storeId: string }>(
  record: T,
  requestedStoreId: string,
): T {
  if (record.storeId !== requestedStoreId) {
    throw new ConflictException('Client identifier is already in use.');
  }
  return record;
}
