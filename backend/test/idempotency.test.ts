import { test, describe, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import { idempotencyService } from '../src/infrastructure/cache/idempotency.service';

describe('Idempotency Service (Pillar 2 Replay Protection)', () => {
  beforeEach(async () => {
    await idempotencyService.clear();
  });

  after(async () => {
    await idempotencyService.close();
  });

  test('accepts first arrival and marks as new (returns true)', async () => {
    const isNew = await idempotencyService.checkAndSet('evt_first_arrival_001', 60);
    assert.equal(isNew, true);
  });

  test('rejects immediate duplicate arrival (returns false)', async () => {
    const id = 'evt_immediate_duplicate_002';
    const first = await idempotencyService.checkAndSet(id, 60);
    assert.equal(first, true);

    const second = await idempotencyService.checkAndSet(id, 60);
    assert.equal(second, false, 'Second checkAndSet with identical eventId must be detected as duplicate');
  });

  test('correctly identifies duplicate state with isDuplicate()', async () => {
    const id = 'evt_duplicate_check_003';
    assert.equal(await idempotencyService.isDuplicate(id), false);

    await idempotencyService.checkAndSet(id, 60);
    assert.equal(await idempotencyService.isDuplicate(id), true);
  });

  test('allows re-registration after TTL expiry', async () => {
    const id = 'evt_ttl_expire_004';
    // Set 1-second TTL
    const first = await idempotencyService.checkAndSet(id, 1);
    assert.equal(first, true);

    // Immediate check -> duplicate
    const immediate = await idempotencyService.checkAndSet(id, 1);
    assert.equal(immediate, false);

    // Wait 1.1s for TTL expiry
    await new Promise((r) => setTimeout(r, 1100));

    // After expiry -> can be re-recorded
    const afterExpiry = await idempotencyService.checkAndSet(id, 1);
    assert.equal(afterExpiry, true, 'Expired eventId must be acceptable again');
  });

  test('handles null, undefined, and empty string safely (returns false)', async () => {
    assert.equal(await idempotencyService.checkAndSet(''), false);
    assert.equal(await idempotencyService.checkAndSet('   '), false);
    assert.equal(await idempotencyService.checkAndSet(null as any), false);
    assert.equal(await idempotencyService.checkAndSet(undefined as any), false);
  });
});
