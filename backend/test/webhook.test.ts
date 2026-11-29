import { test, describe, beforeEach, afterEach, after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'crypto';
import app from '../src/index';
import { defaultCentralConfig } from '../src/config/env';
import { idempotencyService } from '../src/infrastructure/cache/idempotency.service';
import { kioskHubService } from '../src/infrastructure/realtime/kioskHub.service';
import { getOrCreateNodeDatabase } from '../src/infrastructure/db/nodeDb';
import { OrderRepository } from '../src/infrastructure/db/repositories/order.repo';
import { PaymentRepository } from '../src/infrastructure/db/repositories/payment.repo';

describe('Webhook Receiver API (POST /api/v1/payments/webhook & /v1/payments/webhook)', () => {
  const secret = defaultCentralConfig.WEBHOOK_SECRET;
  const prevGateway = defaultCentralConfig.PAYMENT_GATEWAY;

  function buildWebhookPayload(overrides: Record<string, any> = {}) {
    const timestamp = overrides.timestamp || Math.floor(Date.now() / 1000);
    const eventId = overrides.eventId || `evt_test_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
    const kioskId = overrides.kioskId || 'kiosk_delhi_042';
    const jobId = overrides.jobId || 'job_print_9921';
    const orderId = overrides.orderId || 'order_mock_12345';
    const amount = overrides.amount !== undefined ? overrides.amount : 800;
    const status = overrides.status || 'captured';
    const event = overrides.event || (status === 'captured' ? 'payment.captured' : 'payment.failed');

    return {
      event,
      event_id: eventId,
      eventId,
      timestamp,
      orderId,
      amount,
      currency: 'INR',
      status,
      kioskId,
      jobId,
      payload: {
        payment: {
          id: `pay_${Date.now()}`,
          amount,
          currency: 'INR',
          status,
          order_id: orderId,
          notes: { kioskId, jobId },
          created_at: timestamp,
        },
      },
      ...overrides,
    };
  }

  function signPayload(payload: any, customSecret: string = secret): { raw: string; signature: string } {
    const raw = typeof payload === 'string' ? payload : JSON.stringify(payload);
    const signature = crypto.createHmac('sha256', customSecret).update(raw).digest('hex');
    return { raw, signature };
  }

  beforeEach(async () => {
    defaultCentralConfig.PAYMENT_GATEWAY = 'mock';
    await idempotencyService.clear();
    kioskHubService.reset();
  });

  afterEach(async () => {
    defaultCentralConfig.PAYMENT_GATEWAY = prevGateway;
    await idempotencyService.clear();
    kioskHubService.reset();
  });

  after(async () => {
    await idempotencyService.close();
  });

  test('successfully processes valid webhook with HMAC signature', async () => {
    const payload = buildWebhookPayload();
    const { raw, signature } = signPayload(payload);

    const req = new Request('http://localhost/api/v1/payments/webhook', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Gateway-Signature': signature,
        'X-Gateway-Timestamp': payload.timestamp.toString(),
        'X-Gateway-Event-Id': payload.eventId,
      },
      body: raw,
    });

    const res = await app.request(req);
    assert.equal(res.status, 200);

    const body = (await res.json()) as any;
    assert.equal(body.status, 'ok');
    assert.equal(body.processed, true);
    assert.equal(body.eventId, payload.eventId);
  });

  test('works seamlessly with legacy route /v1/payments/webhook', async () => {
    const payload = buildWebhookPayload();
    const { raw, signature } = signPayload(payload);

    const req = new Request('http://localhost/v1/payments/webhook', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Gateway-Signature': signature,
        'X-Gateway-Timestamp': payload.timestamp.toString(),
        'X-Gateway-Event-Id': payload.eventId,
      },
      body: raw,
    });

    const res = await app.request(req);
    assert.equal(res.status, 200);
    const body = (await res.json()) as any;
    assert.equal(body.processed, true);
  });

  test('rejects webhook missing signature header with 401', async () => {
    const payload = buildWebhookPayload();
    const raw = JSON.stringify(payload);

    const req = new Request('http://localhost/api/v1/payments/webhook', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: raw,
    });

    const res = await app.request(req);
    assert.equal(res.status, 401);
    const body = (await res.json()) as any;
    assert.ok(body.error.includes('Missing webhook signature'));
  });

  test('rejects tampered signature with 401', async () => {
    const payload = buildWebhookPayload();
    const { raw, signature } = signPayload(payload);
    const tampered = signature.slice(0, -6) + (signature.endsWith('123456') ? '654321' : '123456');

    const req = new Request('http://localhost/api/v1/payments/webhook', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Gateway-Signature': tampered,
      },
      body: raw,
    });

    const res = await app.request(req);
    assert.equal(res.status, 401);
    const body = (await res.json()) as any;
    assert.ok(body.error.includes('Invalid webhook signature'));
  });

  test('rejects payload if body was modified after signature generation with 401', async () => {
    const payload = buildWebhookPayload({ amount: 800 });
    const { raw, signature } = signPayload(payload);
    const tamperedRaw = raw.replace('800', '100');

    const req = new Request('http://localhost/api/v1/payments/webhook', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Gateway-Signature': signature,
      },
      body: tamperedRaw,
    });

    const res = await app.request(req);
    assert.equal(res.status, 401);
    const body = (await res.json()) as any;
    assert.ok(body.error.includes('Invalid webhook signature'));
  });

  test('rejects timestamp skewed more than 300s into past with 400', async () => {
    const oldTimestamp = Math.floor(Date.now() / 1000) - 400;
    const payload = buildWebhookPayload({ timestamp: oldTimestamp });
    const { raw, signature } = signPayload(payload);

    const req = new Request('http://localhost/api/v1/payments/webhook', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Gateway-Signature': signature,
        'X-Gateway-Timestamp': oldTimestamp.toString(),
      },
      body: raw,
    });

    const res = await app.request(req);
    assert.equal(res.status, 400);
    const body = (await res.json()) as any;
    assert.ok(body.error.includes('Timestamp skew'));
  });

  test('rejects timestamp skewed more than 300s into future with 400', async () => {
    const futureTimestamp = Math.floor(Date.now() / 1000) + 500;
    const payload = buildWebhookPayload({ timestamp: futureTimestamp });
    const { raw, signature } = signPayload(payload);

    const req = new Request('http://localhost/api/v1/payments/webhook', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Gateway-Signature': signature,
        'X-Gateway-Timestamp': futureTimestamp.toString(),
      },
      body: raw,
    });

    const res = await app.request(req);
    assert.equal(res.status, 400);
    const body = (await res.json()) as any;
    assert.ok(body.error.includes('Timestamp skew'));
  });

  test('deduplicates replayed webhook requests via atomic event idempotency', async () => {
    const payload = buildWebhookPayload({ eventId: 'evt_replay_test_5500' });
    const { raw, signature } = signPayload(payload);

    const makeRequest = () =>
      app.request(
        new Request('http://localhost/api/v1/payments/webhook', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Gateway-Signature': signature,
            'X-Gateway-Timestamp': payload.timestamp.toString(),
            'X-Gateway-Event-Id': payload.eventId,
          },
          body: raw,
        })
      );

    // First arrival
    const firstRes = await makeRequest();
    assert.equal(firstRes.status, 200);
    const firstBody = (await firstRes.json()) as any;
    assert.equal(firstBody.processed, true);
    assert.equal(firstBody.duplicate, undefined);

    // Replay arrival
    const replayRes = await makeRequest();
    assert.equal(replayRes.status, 200);
    const replayBody = (await replayRes.json()) as any;
    assert.equal(replayBody.status, 'duplicate_event_acknowledged');
    assert.equal(replayBody.duplicate, true);
  });

  test('dispatches PAYMENT_AUTHORIZED event to active kiosk WebSocket', async () => {
    const kioskId = 'kiosk_active_007';
    const receivedMessages: any[] = [];

    const mockWs: any = {
      readyState: 1, // WebSocket.OPEN
      send: (data: string) => {
        receivedMessages.push(JSON.parse(data));
      },
      on: () => {},
      close: () => {},
    };

    kioskHubService.register(kioskId, mockWs);

    const payload = buildWebhookPayload({
      kioskId,
      jobId: 'job_active_print',
      orderId: 'order_act_123',
      amount: 1200,
    });
    const { raw, signature } = signPayload(payload);

    const req = new Request('http://localhost/api/v1/payments/webhook', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Gateway-Signature': signature,
      },
      body: raw,
    });

    const res = await app.request(req);
    assert.equal(res.status, 200);
    const body = (await res.json()) as any;
    assert.equal(body.dispatched, true);
    assert.equal(receivedMessages.length, 1);
    assert.equal(receivedMessages[0].type, 'PAYMENT_AUTHORIZED');
    assert.equal(receivedMessages[0].jobId, 'job_active_print');
    assert.equal(receivedMessages[0].orderId, 'order_act_123');
    assert.equal(receivedMessages[0].amount, 1200);
  });

  test('queues message safely when target kiosk is offline', async () => {
    const offlineKioskId = 'kiosk_offline_999';

    const payload = buildWebhookPayload({
      kioskId: offlineKioskId,
      jobId: 'job_staged_for_offline',
    });
    const { raw, signature } = signPayload(payload);

    const req = new Request('http://localhost/api/v1/payments/webhook', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Gateway-Signature': signature,
      },
      body: raw,
    });

    const res = await app.request(req);
    assert.equal(res.status, 200);
    const body = (await res.json()) as any;
    assert.equal(body.dispatched, false);
    assert.equal(body.queued, true);

    const pending = kioskHubService.getPendingMessages(offlineKioskId);
    assert.equal(pending.length, 1);
    assert.equal(pending[0].jobId, 'job_staged_for_offline');
  });

  test('dispatches PAYMENT_FAILED when webhook indicates failure', async () => {
    const kioskId = 'kiosk_fail_test';
    const receivedMessages: any[] = [];

    const mockWs: any = {
      readyState: 1,
      send: (data: string) => {
        receivedMessages.push(JSON.parse(data));
      },
      on: () => {},
      close: () => {},
    };

    kioskHubService.register(kioskId, mockWs);

    const payload = buildWebhookPayload({
      kioskId,
      status: 'failed',
      event: 'payment.failed',
    });
    const { raw, signature } = signPayload(payload);

    const req = new Request('http://localhost/api/v1/payments/webhook', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Gateway-Signature': signature,
      },
      body: raw,
    });

    const res = await app.request(req);
    assert.equal(res.status, 200);
    assert.equal(receivedMessages.length, 1);
    assert.equal(receivedMessages[0].type, 'PAYMENT_FAILED');
  });

  test('rejects empty body with 400', async () => {
    const req = new Request('http://localhost/api/v1/payments/webhook', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '',
    });

    const res = await app.request(req);
    assert.equal(res.status, 400);
    const body = (await res.json()) as any;
    assert.ok(body.error.includes('Empty webhook'));
  });

  test('rejects malformed JSON payload after signature check passes', async () => {
    const malformedRaw = '{"event": "payment.captured", unquoted_bad_json}';
    const { signature } = signPayload(malformedRaw);

    const req = new Request('http://localhost/api/v1/payments/webhook', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Gateway-Signature': signature,
      },
      body: malformedRaw,
    });

    const res = await app.request(req);
    assert.equal(res.status, 400);
    const body = (await res.json()) as any;
    assert.ok(body.error.includes('Malformed JSON'));
  });

  test('rejects webhook with missing or empty eventId with 400', async () => {
    const payload = buildWebhookPayload();
    delete (payload as any).eventId;
    delete (payload as any).event_id;
    delete (payload as any).paymentId;
    delete (payload as any).payload.payment.id;

    const { raw, signature } = signPayload(payload);

    const req = new Request('http://localhost/api/v1/payments/webhook', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Gateway-Signature': signature,
      },
      body: raw,
    });

    const res = await app.request(req);
    assert.equal(res.status, 400);
    const body = (await res.json()) as any;
    assert.ok(body.error.includes('Missing or empty eventId/paymentId'));
  });

  test('rejects webhook with missing timestamp with 400', async () => {
    const payload = buildWebhookPayload();
    delete (payload as any).timestamp;
    delete (payload as any).payload.payment.created_at;

    const { raw, signature } = signPayload(payload);

    const req = new Request('http://localhost/api/v1/payments/webhook', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Gateway-Signature': signature,
      },
      body: raw,
    });

    const res = await app.request(req);
    assert.equal(res.status, 400);
    const body = (await res.json()) as any;
    assert.ok(body.error.includes('Missing webhook timestamp'));
  });

  test('rejects payload timestamp spoofing where header is fresh but signed body is skewed > 300s', async () => {
    const oldTimestamp = Math.floor(Date.now() / 1000) - 500;
    const currentTimestamp = Math.floor(Date.now() / 1000);

    const payload = buildWebhookPayload({ timestamp: oldTimestamp });
    const { raw, signature } = signPayload(payload);

    const req = new Request('http://localhost/api/v1/payments/webhook', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Gateway-Signature': signature,
        'X-Gateway-Timestamp': currentTimestamp.toString(),
      },
      body: raw,
    });

    const res = await app.request(req);
    assert.equal(res.status, 400);
    const body = (await res.json()) as any;
    assert.ok(body.error.includes('Timestamp skew'));
  });

  test('does NOT dispatch PAYMENT_AUTHORIZED on uncaptured statuses', async () => {
    const kioskId = 'kiosk_cancel_test';
    const receivedMessages: any[] = [];

    const mockWs: any = {
      readyState: 1,
      send: (data: string) => receivedMessages.push(JSON.parse(data)),
      on: () => {},
      close: () => {},
    };
    kioskHubService.register(kioskId, mockWs);

    const cancelPayload = buildWebhookPayload({
      kioskId,
      status: 'cancelled',
      event: 'payment.cancelled',
    });
    const { raw: cancelRaw, signature: cancelSig } = signPayload(cancelPayload);

    const resA = await app.request(
      new Request('http://localhost/api/v1/payments/webhook', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Gateway-Signature': cancelSig,
        },
        body: cancelRaw,
      })
    );

    assert.equal(resA.status, 200);
    const bodyA = (await resA.json()) as any;
    assert.equal(bodyA.messageType, 'unhandled_event');
    assert.equal(bodyA.dispatched, false);
    assert.equal(receivedMessages.length, 0);
  });

  test('high concurrency stress test: 20 parallel webhooks with exact same eventId', async () => {
    const kioskId = 'kiosk_concurrent_hub';
    const receivedMessages: any[] = [];

    const mockWs: any = {
      readyState: 1,
      send: (data: string) => receivedMessages.push(JSON.parse(data)),
      on: () => {},
      close: () => {},
    };
    kioskHubService.register(kioskId, mockWs);

    const sharedEventId = 'evt_concurrent_stress_9999';
    const payload = buildWebhookPayload({
      kioskId,
      eventId: sharedEventId,
      jobId: 'job_concurrent_1',
    });
    const { raw, signature } = signPayload(payload);

    const requests = Array.from({ length: 20 }, () =>
      app.request(
        new Request('http://localhost/api/v1/payments/webhook', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Gateway-Signature': signature,
            'X-Gateway-Timestamp': payload.timestamp.toString(),
            'X-Gateway-Event-Id': sharedEventId,
          },
          body: raw,
        })
      )
    );

    const responses = await Promise.all(requests);
    const bodies = await Promise.all(responses.map((r) => r.json() as Promise<any>));

    const initialProcessed = bodies.filter((b) => b.processed === true && b.duplicate !== true);
    const duplicates = bodies.filter((b) => b.duplicate === true && b.status === 'duplicate_event_acknowledged');

    assert.equal(initialProcessed.length, 1, 'Exactly one concurrent request must be accepted as unique');
    assert.equal(duplicates.length, 19, 'All 19 concurrent replays must be recognized as duplicates');
    assert.equal(receivedMessages.length, 1, 'Exactly one PAYMENT_AUTHORIZED event must be dispatched to Kiosk');
    assert.equal(receivedMessages[0].jobId, 'job_concurrent_1');
  });

  test('persists payment in database and updates order status to paid upon payment.captured', async () => {
    const { d1 } = getOrCreateNodeDatabase();
    const kioskId = 'kiosk_db_capture_01';
    const orderId = `ord_db_test_${Date.now()}`;
    const paymentId = `pay_db_test_${Date.now()}`;

    // Pre-create order in platform_orders
    await OrderRepository.create(d1, {
      orderId,
      deviceId: kioskId,
      jobId: 'job_db_webhook_01',
      amountPaise: 800,
      commissionPaise: 16,
    });

    const payload = buildWebhookPayload({
      kioskId,
      orderId,
      paymentId,
      amount: 800,
      event: 'payment.captured',
      status: 'captured',
    });
    // Ensure payload inner payment id matches
    payload.payload.payment.id = paymentId;
    payload.payload.payment.order_id = orderId;

    const { raw, signature } = signPayload(payload);

    const res = await app.request(
      new Request('http://localhost/api/v1/payments/webhook', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Gateway-Signature': signature,
          'X-Gateway-Timestamp': payload.timestamp.toString(),
          'X-Gateway-Event-Id': payload.eventId,
        },
        body: raw,
      })
    );
    assert.equal(res.status, 200);

    // Verify payment record in database
    const paymentRecord = await PaymentRepository.findById(d1, paymentId);
    assert.notEqual(paymentRecord, null);
    assert.equal(paymentRecord!.payment_id, paymentId);
    assert.equal(paymentRecord!.order_id, orderId);
    assert.equal(paymentRecord!.status, 'captured');
    assert.equal(paymentRecord!.amount_paise, 800);

    // Verify order status updated to 'paid'
    const updatedOrder = await OrderRepository.findById(d1, orderId);
    assert.notEqual(updatedOrder, null);
    assert.equal(updatedOrder!.status, 'paid');
  });

  test('strictly rejects refund events from dispatching PAYMENT_AUTHORIZED and updates DB to refunded', async () => {
    const { d1 } = getOrCreateNodeDatabase();
    const kioskId = 'kiosk_refund_test_01';
    const orderId = `ord_rfnd_${Date.now()}`;
    const paymentId = `pay_rfnd_${Date.now()}`;

    const receivedMessages: any[] = [];
    const mockWs: any = {
      readyState: 1,
      send: (data: string) => receivedMessages.push(JSON.parse(data)),
      on: () => {},
      close: () => {},
    };
    kioskHubService.register(kioskId, mockWs);

    // Pre-create order
    await OrderRepository.create(d1, {
      orderId,
      deviceId: kioskId,
      jobId: 'job_refund_01',
      amountPaise: 1000,
      commissionPaise: 20,
    });

    // Refund payload where inner payment might have status: 'captured'
    const payload = buildWebhookPayload({
      kioskId,
      orderId,
      paymentId,
      amount: 1000,
      event: 'refund.processed',
      status: 'captured', // Conflicting status: event is refund but payment entity says captured
    });
    payload.payload.payment.id = paymentId;

    const { raw, signature } = signPayload(payload);

    const res = await app.request(
      new Request('http://localhost/api/v1/payments/webhook', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Gateway-Signature': signature,
          'X-Gateway-Timestamp': payload.timestamp.toString(),
          'X-Gateway-Event-Id': payload.eventId,
        },
        body: raw,
      })
    );
    assert.equal(res.status, 200);
    const body = (await res.json()) as any;
    assert.equal(body.messageType, 'unhandled_event');

    // MUST NOT have dispatched PAYMENT_AUTHORIZED to kiosk WebSocket!
    assert.equal(receivedMessages.length, 0);

    // Verify DB updated order status to refunded
    const updatedOrder = await OrderRepository.findById(d1, orderId);
    assert.notEqual(updatedOrder, null);
    assert.equal(updatedOrder!.status, 'refunded');

    const paymentRecord = await PaymentRepository.findById(d1, paymentId);
    assert.notEqual(paymentRecord, null);
    assert.equal(paymentRecord!.status, 'refunded');
  });

  test('prioritizes failure event: payment.failed with status: captured does NOT authorize printing', async () => {
    const kioskId = 'kiosk_fail_prio_01';
    const receivedMessages: any[] = [];
    const mockWs: any = {
      readyState: 1,
      send: (data: string) => receivedMessages.push(JSON.parse(data)),
      on: () => {},
      close: () => {},
    };
    kioskHubService.register(kioskId, mockWs);

    const payload = buildWebhookPayload({
      kioskId,
      event: 'payment.failed',
      status: 'captured', // Malicious or corrupted inner status
    });

    const { raw, signature } = signPayload(payload);

    const res = await app.request(
      new Request('http://localhost/api/v1/payments/webhook', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Gateway-Signature': signature,
          'X-Gateway-Timestamp': payload.timestamp.toString(),
          'X-Gateway-Event-Id': payload.eventId,
        },
        body: raw,
      })
    );
    assert.equal(res.status, 200);
    const body = (await res.json()) as any;
    assert.equal(body.messageType, 'PAYMENT_FAILED');

    // Must have dispatched PAYMENT_FAILED, NEVER PAYMENT_AUTHORIZED
    assert.equal(receivedMessages.length, 1);
    assert.equal(receivedMessages[0].type, 'PAYMENT_FAILED');
  });
});
