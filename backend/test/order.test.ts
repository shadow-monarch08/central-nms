import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'http';
import app from '../src/index';
import { defaultCentralConfig } from '../src/config/env';
import { getOrCreateNodeDatabase } from '../src/infrastructure/db/nodeDb';
import { OrderRepository } from '../src/infrastructure/db/repositories/order.repo';
import { DeviceRepository } from '../src/infrastructure/db/repositories/device.repo';

describe('Order Creation & Capped Commission API (POST /api/v1/orders & /v1/orders)', () => {
  let mockGatewayServer: http.Server;
  let mockGatewayPort: number;
  let lastGatewayRequestBody: any = null;
  let mockGatewayStatusToReturn = 201;
  const prevGateway = defaultCentralConfig.PAYMENT_GATEWAY;
  const prevProcessGateway = process.env.PAYMENT_GATEWAY;
  const prevProcessMockUrl = process.env.MOCK_GATEWAY_URL;

  before(async () => {
    defaultCentralConfig.PAYMENT_GATEWAY = 'mock';
    process.env.PAYMENT_GATEWAY = 'mock';
    // Spin up an ephemeral HTTP server simulating the Mock Payment Gateway
    mockGatewayServer = http.createServer((req, res) => {
      let body = '';
      req.on('data', (chunk) => {
        body += chunk;
      });
      req.on('end', () => {
        if (body) {
          try {
            lastGatewayRequestBody = JSON.parse(body);
          } catch {
            lastGatewayRequestBody = body;
          }
        }

        if (mockGatewayStatusToReturn === 201) {
          res.writeHead(201, { 'Content-Type': 'application/json' });
          res.end(
            JSON.stringify({
              id: 'order_mock_test_12345',
              orderId: 'order_mock_test_12345',
              amount: lastGatewayRequestBody?.amount || 800,
              currency: 'INR',
              status: 'created',
              checkout_url: `http://127.0.0.1:${mockGatewayPort}/checkout/order_mock_test_12345`,
              checkoutUrl: `http://127.0.0.1:${mockGatewayPort}/checkout/order_mock_test_12345`,
              created_at: Math.floor(Date.now() / 1000),
              notes: lastGatewayRequestBody?.notes,
            })
          );
        } else {
          res.writeHead(mockGatewayStatusToReturn, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: 'Gateway Internal Simulation Failure' }));
        }
      });
    });

    await new Promise<void>((resolve) => {
      mockGatewayServer.listen(0, '127.0.0.1', () => {
        const address = mockGatewayServer.address() as any;
        mockGatewayPort = address.port;
        defaultCentralConfig.MOCK_GATEWAY_URL = `http://127.0.0.1:${mockGatewayPort}`;
        process.env.MOCK_GATEWAY_URL = `http://127.0.0.1:${mockGatewayPort}`;
        resolve();
      });
    });
  });

  after(async () => {
    defaultCentralConfig.PAYMENT_GATEWAY = prevGateway;
    if (prevProcessGateway === undefined) {
      delete process.env.PAYMENT_GATEWAY;
    } else {
      process.env.PAYMENT_GATEWAY = prevProcessGateway;
    }
    if (prevProcessMockUrl === undefined) {
      delete process.env.MOCK_GATEWAY_URL;
    } else {
      process.env.MOCK_GATEWAY_URL = prevProcessMockUrl;
    }
    await new Promise<void>((resolve) => {
      mockGatewayServer.close(() => resolve());
    });
  });

  test('successfully relays order and calculates 5% commission under cap', async () => {
    mockGatewayStatusToReturn = 201;

    // Amount = ₹8.00 (800 paise). Commission: 800 * 0.05 = 40 paise (min(40, 3000) = 40)
    const req = new Request('http://localhost/api/v1/orders', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        kioskId: 'kiosk_delhi_042',
        amountInPaise: 800,
        jobId: 'job_print_9921',
        notes: { document: 'assignment.pdf', pages: 4 },
      }),
    });

    const res = await app.request(req);
    assert.equal(res.status, 201);

    const body = (await res.json()) as any;
    assert.equal(body.orderId, 'order_mock_test_12345');
    assert.equal(body.amount, 800);
    assert.equal(body.commission, 40);
    assert.equal(body.currency, 'INR');
    assert.equal(body.kioskId, 'kiosk_delhi_042');
    assert.equal(body.jobId, 'job_print_9921');
    assert.ok(body.checkoutUrl.includes('order_mock_test_12345'));

    // Assert what was relayed to the Mock Gateway
    assert.equal(lastGatewayRequestBody.amount, 800);
    assert.equal(lastGatewayRequestBody.receipt, 'rcpt_job_print_9921');
    assert.equal(lastGatewayRequestBody.notes.kioskId, 'kiosk_delhi_042');
    assert.equal(lastGatewayRequestBody.notes.jobId, 'job_print_9921');
    assert.equal(lastGatewayRequestBody.notes.platformCommissionPaise, 40);
    assert.equal(lastGatewayRequestBody.notes.document, 'assignment.pdf');
  });

  test('also works seamlessly via legacy /v1/orders route', async () => {
    mockGatewayStatusToReturn = 201;

    const req = new Request('http://localhost/v1/orders', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        kioskId: 'kiosk_delhi_042',
        amountInPaise: 800,
        jobId: 'job_print_legacy',
      }),
    });

    const res = await app.request(req);
    assert.equal(res.status, 201);
    const body = (await res.json()) as any;
    assert.equal(body.orderId, 'order_mock_test_12345');
  });

  test('enforces hard flat cap of 3000 paise (₹30.00) on large orders', async () => {
    mockGatewayStatusToReturn = 201;

    // Amount = ₹1000.00 (100,000 paise). 5% would be 5000 paise, capped at 3000 paise
    const req = new Request('http://localhost/api/v1/orders', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        kioskId: 'kiosk_delhi_042',
        amountInPaise: 100000,
        jobId: 'job_thesis_large',
      }),
    });

    const res = await app.request(req);
    assert.equal(res.status, 201);

    const body = (await res.json()) as any;
    assert.equal(body.amount, 100000);
    assert.equal(body.commission, 3000); // Strict ₹30 cap assertion!
    assert.equal(lastGatewayRequestBody.notes.platformCommissionPaise, 3000);
  });

  test('calculates correct commission for ₹15.00 order (1500 paise -> 75 paise)', async () => {
    mockGatewayStatusToReturn = 201;

    const req = new Request('http://localhost/api/v1/orders', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        kioskId: 'kiosk_delhi_042',
        amountInPaise: 1500,
        jobId: 'job_1500',
      }),
    });

    const res = await app.request(req);
    assert.equal(res.status, 201);
    const body = (await res.json()) as any;
    assert.equal(body.commission, 75);
  });

  test('rejects missing or empty kioskId with 400', async () => {
    const req = new Request('http://localhost/api/v1/orders', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        amountInPaise: 800,
        jobId: 'job_missing_kiosk',
      }),
    });

    const res = await app.request(req);
    assert.equal(res.status, 400);
    const body = (await res.json()) as any;
    assert.ok(body.error.includes('kioskId'));
  });

  test('rejects missing, zero, negative, or non-integer amount with 400', async () => {
    const resMissing = await app.request(
      new Request('http://localhost/api/v1/orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ kioskId: 'kiosk_1', jobId: 'job_1' }),
      })
    );
    assert.equal(resMissing.status, 400);

    const resZero = await app.request(
      new Request('http://localhost/api/v1/orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ kioskId: 'kiosk_1', jobId: 'job_1', amountInPaise: 0 }),
      })
    );
    assert.equal(resZero.status, 400);

    const resNegative = await app.request(
      new Request('http://localhost/api/v1/orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ kioskId: 'kiosk_1', jobId: 'job_1', amountInPaise: -500 }),
      })
    );
    assert.equal(resNegative.status, 400);

    const resFloat = await app.request(
      new Request('http://localhost/api/v1/orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ kioskId: 'kiosk_1', jobId: 'job_1', amountInPaise: 8.5 }),
      })
    );
    assert.equal(resFloat.status, 400);
  });

  test('rejects missing or empty jobId with 400', async () => {
    const req = new Request('http://localhost/api/v1/orders', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        kioskId: 'kiosk_delhi_042',
        amountInPaise: 800,
        jobId: '   ',
      }),
    });

    const res = await app.request(req);
    assert.equal(res.status, 400);
    const body = (await res.json()) as any;
    assert.ok(body.error.includes('jobId'));
  });

  test('rejects invalid currency type or empty string with 400', async () => {
    const resEmpty = await app.request(
      new Request('http://localhost/api/v1/orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          kioskId: 'kiosk_delhi_042',
          amountInPaise: 800,
          jobId: 'job_curr_test',
          currency: '   ',
        }),
      })
    );
    assert.equal(resEmpty.status, 400);
  });

  test('returns 502 Bad Gateway when payment gateway rejects order', async () => {
    mockGatewayStatusToReturn = 500;

    const req = new Request('http://localhost/api/v1/orders', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        kioskId: 'kiosk_delhi_042',
        amountInPaise: 800,
        jobId: 'job_fail_upstream',
      }),
    });

    const res = await app.request(req);
    assert.equal(res.status, 502);
    const body = (await res.json()) as any;
    assert.ok(body.error.includes('rejected'));
  });

  test('returns 502 Bad Gateway when payment gateway is completely unreachable', async () => {
    defaultCentralConfig.MOCK_GATEWAY_URL = 'http://127.0.0.1:59999';

    const req = new Request('http://localhost/api/v1/orders', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        kioskId: 'kiosk_delhi_042',
        amountInPaise: 800,
        jobId: 'job_offline_gateway',
      }),
    });

    const res = await app.request(req);
    assert.equal(res.status, 502);
    const body = (await res.json()) as any;
    assert.ok(body.error.includes('Failed to communicate with payment gateway') || body.error.includes('fetch failed'));

    defaultCentralConfig.MOCK_GATEWAY_URL = `http://127.0.0.1:${mockGatewayPort}`;
  });

  test('persists platform_order in SQLite database when order is created', async () => {
    mockGatewayStatusToReturn = 201;
    const { d1 } = getOrCreateNodeDatabase();

    const orderReq = new Request('http://localhost/api/v1/orders', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        kioskId: 'kiosk_persisted_01',
        amountInPaise: 1200,
        jobId: 'job_db_test_001',
        notes: { doc: 'invoice.pdf' },
      }),
    });

    const res = await app.request(orderReq);
    assert.equal(res.status, 201);
    const body = (await res.json()) as any;
    assert.equal(body.orderId, 'order_mock_test_12345');

    // Verify row was persisted in SQLite database
    const dbOrder = await OrderRepository.findById(d1, 'order_mock_test_12345');
    assert.notEqual(dbOrder, null);
    assert.equal(dbOrder!.order_id, 'order_mock_test_12345');
    assert.equal(dbOrder!.device_id, 'kiosk_persisted_01');
    assert.equal(dbOrder!.amount_paise, 1200);
    assert.equal(dbOrder!.commission_paise, 60); // 1200 * 0.05 = 60
    assert.equal(dbOrder!.status, 'created');
  });

  test('applies custom commission rate and forwards subMerchantId when device has custom settings in DB', async () => {
    mockGatewayStatusToReturn = 201;
    const { d1 } = getOrCreateNodeDatabase();

    // Seed device with custom commission rate (5%) and sub_merchant_id
    const deviceId = 'kiosk_custom_merchant_99';
    await DeviceRepository.ensureDeviceExists(d1, deviceId);
    await d1
      .prepare('UPDATE devices SET commission_rate = ?, sub_merchant_id = ? WHERE device_id = ?')
      .bind(0.05, 'sub_merchant_delhi_press', deviceId)
      .run();

    const orderReq = new Request('http://localhost/api/v1/orders', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        kioskId: deviceId,
        amountInPaise: 2000, // 2000 * 0.05 = 100 paise commission
        jobId: 'job_custom_comm_test',
      }),
    });

    const res = await app.request(orderReq);
    assert.equal(res.status, 201);
    const body = (await res.json()) as any;

    assert.equal(body.commission, 100);
    assert.equal(lastGatewayRequestBody.notes.platformCommissionPaise, 100);
    assert.equal(lastGatewayRequestBody.notes.subMerchantId, 'sub_merchant_delhi_press');
  });

  test('gates subMerchantId when vendor KYC is UNDER_REVIEW and enforces HMAC auth when ORDER_AUTH_REQUIRED=true', async () => {
    const { d1 } = getOrCreateNodeDatabase();
    const { computeHmac, hashBody } = await import('../src/app/utils/crypto');
    const prevAuthReq = process.env.ORDER_AUTH_REQUIRED;

    try {
      const deviceId = 'kiosk_hmac_secure_01';
      await DeviceRepository.ensureDeviceExists(d1, deviceId);
      const nowIso = new Date().toISOString();

      await d1
        .prepare(
          `INSERT OR REPLACE INTO vendors (
            vendor_id, name, email, phone, account_type, kyc_status, cashfree_status, created_at, updated_at
          ) VALUES (?, ?, ?, ?, 'INDIVIDUAL', 'UNDER_REVIEW', 'PENDING', ?, ?)`
        )
        .bind('vnd_unverified_01', 'Test Shop', 'shop@example.com', '9876543210', nowIso, nowIso)
        .run();

      await d1
        .prepare('UPDATE devices SET device_secret = ?, sub_merchant_id = ? WHERE device_id = ?')
        .bind('sec_hmac_test_secret_123', 'vnd_unverified_01', deviceId)
        .run();

      process.env.ORDER_AUTH_REQUIRED = 'true';

      // 1. Unauthenticated call rejected with 401
      const unauthRes = await app.request(
        new Request('http://localhost/api/v1/orders', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ kioskId: deviceId, amountInPaise: 1000, jobId: 'job_sec_1' }),
        })
      );
      assert.equal(unauthRes.status, 401);

      // 2. Signed request succeeds & omits unverified vendor subMerchantId
      const payloadStr = JSON.stringify({ kioskId: deviceId, amountInPaise: 1000, jobId: 'job_sec_2' });
      const ts = Date.now();
      const bodyHash = await hashBody(payloadStr);
      const sig = await computeHmac('sec_hmac_test_secret_123', `${ts}:POST:/api/v1/orders:${bodyHash}`);

      const signedRes = await app.request(
        new Request('http://localhost/api/v1/orders', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-device-id': deviceId,
            'x-device-timestamp': String(ts),
            'x-device-signature': sig,
          },
          body: payloadStr,
        })
      );
      assert.equal(signedRes.status, 201);
      assert.equal(lastGatewayRequestBody.notes.subMerchantId, undefined);
      assert.equal(lastGatewayRequestBody.notes.vendorPendingKyc, 'true');

      // 3. Mismatched kioskId in signed payload rejected with 403
      const spoofStr = JSON.stringify({ kioskId: 'other_kiosk', amountInPaise: 1000, jobId: 'job_sec_3' });
      const spoofHash = await hashBody(spoofStr);
      const spoofSig = await computeHmac('sec_hmac_test_secret_123', `${ts}:POST:/api/v1/orders:${spoofHash}`);
      const spoofRes = await app.request(
        new Request('http://localhost/api/v1/orders', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-device-id': deviceId,
            'x-device-timestamp': String(ts),
            'x-device-signature': spoofSig,
          },
          body: spoofStr,
        })
      );
      assert.equal(spoofRes.status, 403);
    } finally {
      if (prevAuthReq === undefined) {
        delete process.env.ORDER_AUTH_REQUIRED;
      } else {
        process.env.ORDER_AUTH_REQUIRED = prevAuthReq;
      }
    }
  });
});
