import { test, describe, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { centralEscrowService } from '../src/app/services/centralEscrow.service';

describe('Central Escrow Service (10-Minute Digital Refund Buffer)', () => {
  beforeEach(() => {
    centralEscrowService.clearAll();
  });

  afterEach(() => {
    centralEscrowService.clearAll();
  });

  test('schedules 10-minute escrow timer and records state as PENDING_CLAIM', () => {
    const record = centralEscrowService.scheduleRefund({
      orderId: 'ord_escrow_01',
      paymentId: 'pay_escrow_01',
      amountInPaise: 800,
      delayMs: 600000,
      reason: 'PAPER_JAM',
    });

    assert.equal(record.orderId, 'ord_escrow_01');
    assert.equal(record.paymentId, 'pay_escrow_01');
    assert.equal(record.status, 'PENDING_CLAIM');
    assert.equal(record.amountInPaise, 800);
    assert.ok(record.expiresAt > record.scheduledAt);

    const lookup = centralEscrowService.getEscrowStatus('ord_escrow_01');
    assert.notEqual(lookup, null);
    assert.equal(lookup?.status, 'PENDING_CLAIM');
  });

  test('cancels pending refund timer when cash claim is settled at counter', () => {
    centralEscrowService.scheduleRefund({
      orderId: 'ord_escrow_02',
      paymentId: 'pay_escrow_02',
      amountInPaise: 1200,
      delayMs: 600000,
    });

    const cancelled = centralEscrowService.cancelRefund('ord_escrow_02', 'SETTLED_CASH_MANUAL');

    assert.notEqual(cancelled, null);
    assert.equal(cancelled?.status, 'CANCELLED_CASH_SETTLED');

    const lookup = centralEscrowService.getEscrowStatus('ord_escrow_02');
    assert.equal(lookup?.status, 'CANCELLED_CASH_SETTLED');
  });

  test('cancels pending refund timer when resolved via free reprint', () => {
    centralEscrowService.scheduleRefund({
      orderId: 'ord_escrow_03',
      paymentId: 'pay_escrow_03',
      amountInPaise: 1500,
      delayMs: 600000,
    });

    const cancelled = centralEscrowService.cancelRefund('ord_escrow_03', 'RESOLVED_VIA_REPRINT');

    assert.notEqual(cancelled, null);
    assert.equal(cancelled?.status, 'CANCELLED_REPRINT');
  });

  test('lists all pending escrow records with listPending()', () => {
    centralEscrowService.scheduleRefund({
      orderId: 'ord_p1',
      paymentId: 'pay_p1',
      amountInPaise: 500,
    });
    centralEscrowService.scheduleRefund({
      orderId: 'ord_p2',
      paymentId: 'pay_p2',
      amountInPaise: 1000,
    });

    const pending = centralEscrowService.listPending();
    assert.equal(pending.length, 2);

    centralEscrowService.cancelRefund('ord_p1', 'SETTLED_CASH_MANUAL');
    const pendingAfter = centralEscrowService.listPending();
    assert.equal(pendingAfter.length, 1);
    assert.equal(pendingAfter[0].orderId, 'ord_p2');
  });

  test('prevents re-scheduling already cancelled or resolved escrow', () => {
    centralEscrowService.scheduleRefund({
      orderId: 'ord_escrow_04',
      paymentId: 'pay_escrow_04',
      amountInPaise: 800,
    });

    centralEscrowService.cancelRefund('ord_escrow_04', 'SETTLED_CASH_MANUAL');

    const reschedule = centralEscrowService.scheduleRefund({
      orderId: 'ord_escrow_04',
      paymentId: 'pay_escrow_04',
      amountInPaise: 800,
    });

    assert.equal(reschedule.status, 'CANCELLED_CASH_SETTLED');
  });
});
