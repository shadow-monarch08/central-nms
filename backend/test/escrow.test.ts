import { test, describe, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import app from '../src/index';
import { centralEscrowService } from '../src/app/services/centralEscrow.service';

describe('Escrow API (POST & GET /api/v1/escrow & /v1/escrow)', () => {
  beforeEach(() => {
    centralEscrowService.clearAll();
  });

  afterEach(() => {
    centralEscrowService.clearAll();
  });

  test('POST /api/v1/escrow/schedule successfully schedules escrow', async () => {
    const res = await app.request(
      new Request('http://localhost/api/v1/escrow/schedule', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          orderId: 'ord_escrow_api_01',
          paymentId: 'pay_escrow_api_01',
          amountInPaise: 800,
          reason: 'FEED_JAM',
        }),
      })
    );

    assert.equal(res.status, 201);
    const body = (await res.json()) as any;
    assert.equal(body.status, 'scheduled');
    assert.equal(body.record.orderId, 'ord_escrow_api_01');
    assert.equal(body.record.status, 'PENDING_CLAIM');
  });

  test('POST /api/v1/escrow/cancel cancels pending escrow', async () => {
    centralEscrowService.scheduleRefund({
      orderId: 'ord_cancel_api_02',
      paymentId: 'pay_02',
      amountInPaise: 800,
    });

    const res = await app.request(
      new Request('http://localhost/api/v1/escrow/cancel', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          orderId: 'ord_cancel_api_02',
          reason: 'SETTLED_CASH_MANUAL',
        }),
      })
    );

    assert.equal(res.status, 200);
    const body = (await res.json()) as any;
    assert.equal(body.status, 'cancelled');
    assert.equal(body.record.status, 'CANCELLED_CASH_SETTLED');
  });

  test('GET /api/v1/escrow/status/:orderId retrieves status', async () => {
    centralEscrowService.scheduleRefund({
      orderId: 'ord_lookup_03',
      paymentId: 'pay_03',
      amountInPaise: 1200,
    });

    const res = await app.request(new Request('http://localhost/api/v1/escrow/status/ord_lookup_03'));
    assert.equal(res.status, 200);
    const body = (await res.json()) as any;
    assert.equal(body.orderId, 'ord_lookup_03');
    assert.equal(body.status, 'PENDING_CLAIM');
  });

  test('GET /api/v1/escrow/pending returns pending list', async () => {
    centralEscrowService.scheduleRefund({
      orderId: 'ord_pending_04',
      paymentId: 'pay_04',
      amountInPaise: 1000,
    });

    const res = await app.request(new Request('http://localhost/api/v1/escrow/pending'));
    assert.equal(res.status, 200);
    const body = (await res.json()) as any;
    assert.equal(body.count, 1);
    assert.equal(body.escrow[0].orderId, 'ord_pending_04');
  });
});
