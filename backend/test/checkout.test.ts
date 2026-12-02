import { test, describe, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import app from '../src/index';
import { getOrCreateNodeDatabase } from '../src/infrastructure/db/nodeDb';
import { OrderRepository } from '../src/infrastructure/db/repositories/order.repo';
import { defaultCentralConfig } from '../src/config/env';

describe('Hosted Checkout Route (GET /checkout/:orderId)', () => {
  const prevGateway = defaultCentralConfig.PAYMENT_GATEWAY;
  const prevKeyId = defaultCentralConfig.RAZORPAY_KEY_ID;
  const prevProcessGateway = process.env.PAYMENT_GATEWAY;
  const prevProcessKeyId = process.env.RAZORPAY_KEY_ID;
  const prevProcessCfEnv = process.env.CASHFREE_ENV;

  beforeEach(() => {
    process.env.PAYMENT_GATEWAY = prevProcessGateway;
    process.env.RAZORPAY_KEY_ID = prevProcessKeyId;
    process.env.CASHFREE_ENV = prevProcessCfEnv;
  });

  afterEach(() => {
    defaultCentralConfig.PAYMENT_GATEWAY = prevGateway;
    defaultCentralConfig.RAZORPAY_KEY_ID = prevKeyId;
    process.env.PAYMENT_GATEWAY = prevProcessGateway;
    process.env.RAZORPAY_KEY_ID = prevProcessKeyId;
    process.env.CASHFREE_ENV = prevProcessCfEnv;
  });

  test('returns 404 on unknown orderId for both HTML and JSON session endpoints', async () => {
    const htmlRes = await app.request(new Request('http://localhost/checkout/non_existent_order_999'));
    assert.equal(htmlRes.status, 404);

    const sessionRes = await app.request(new Request('http://localhost/checkout/non_existent_order_999/session'));
    assert.equal(sessionRes.status, 404);
    const json = (await sessionRes.json()) as any;
    assert.equal(json.success, false);
    assert.equal(json.code, 'NOT_FOUND');
  });

  test('serves unified Checkout SPA HTML and Cashfree session JSON when PAYMENT_GATEWAY=cashfree', async () => {
    const { d1 } = getOrCreateNodeDatabase();
    await OrderRepository.create(d1, {
      orderId: 'order_checkout_cf_01',
      deviceId: 'pi_kiosk_01',
      jobId: 'job_checkout_cf_01',
      amountPaise: 1000,
      commissionPaise: 20,
      currency: 'INR',
      notes: {
        tokenNumber: 3,
        paymentSessionId: 'session_cf_live_test_999',
      },
    });

    process.env.PAYMENT_GATEWAY = 'cashfree';
    process.env.CASHFREE_ENV = 'sandbox';

    const pageRes = await app.request(new Request('http://localhost/checkout/order_checkout_cf_01'));
    assert.equal(pageRes.status, 200);
    const html = await pageRes.text();
    assert.ok(html.includes('<div id="root"></div>'));

    const sessionRes = await app.request(new Request('http://localhost/checkout/order_checkout_cf_01/session'));
    assert.equal(sessionRes.status, 200);
    const session = (await sessionRes.json()) as any;
    assert.equal(session.success, true);
    assert.equal(session.gateway, 'cashfree');
    assert.equal(session.isTestMode, true);
    assert.equal(session.amountInr, '10.00');
    assert.equal(session.tokenDisplay, 'Token #03');
    assert.equal(session.paymentSessionId, 'session_cf_live_test_999');
  });

  test('serves unified Checkout SPA HTML and Razorpay session JSON when PAYMENT_GATEWAY=razorpay', async () => {
    const { d1 } = getOrCreateNodeDatabase();
    await OrderRepository.create(d1, {
      orderId: 'order_checkout_rzp_01',
      deviceId: 'pi_kiosk_01',
      jobId: 'job_checkout_01',
      amountPaise: 1500,
      commissionPaise: 30,
      currency: 'INR',
      notes: { tokenNumber: 7 },
    });

    process.env.PAYMENT_GATEWAY = 'razorpay';
    process.env.RAZORPAY_KEY_ID = 'rzp_test_sandbox_id';

    const res = await app.request(new Request('http://localhost/checkout/order_checkout_rzp_01'));
    assert.equal(res.status, 200);

    const sessionRes = await app.request(new Request('http://localhost/api/v1/checkout/order_checkout_rzp_01'));
    assert.equal(sessionRes.status, 200);
    const session = (await sessionRes.json()) as any;
    assert.equal(session.gateway, 'razorpay');
    assert.equal(session.razorpayKeyId, 'rzp_test_sandbox_id');
    assert.equal(session.amountInr, '15.00');
    assert.equal(session.isTestMode, true);
    assert.equal(session.tokenDisplay, 'Token #07');
  });

  test('reports paid status in checkout session JSON when order is already paid', async () => {
    const { d1 } = getOrCreateNodeDatabase();
    await OrderRepository.create(d1, {
      orderId: 'order_checkout_paid_02',
      deviceId: 'pi_kiosk_01',
      jobId: 'job_checkout_02',
      amountPaise: 600,
      commissionPaise: 12,
      currency: 'INR',
    });
    await OrderRepository.updateStatus(d1, 'order_checkout_paid_02', 'paid');

    const res = await app.request(new Request('http://localhost/checkout/order_checkout_paid_02'));
    assert.equal(res.status, 200);

    const sessionRes = await app.request(new Request('http://localhost/checkout/order_checkout_paid_02/session'));
    assert.equal(sessionRes.status, 200);
    const session = (await sessionRes.json()) as any;
    assert.equal(session.status, 'paid');
    assert.equal(session.amountInr, '6.00');
  });

  test('redirects (302) to Mock Gateway checkout when PAYMENT_GATEWAY=mock', async () => {
    const { d1 } = getOrCreateNodeDatabase();
    await OrderRepository.create(d1, {
      orderId: 'order_checkout_mock_03',
      deviceId: 'pi_kiosk_01',
      jobId: 'job_checkout_03',
      amountPaise: 400,
      commissionPaise: 8,
      currency: 'INR',
    });

    process.env.PAYMENT_GATEWAY = 'mock';

    const res = await app.request(new Request('http://localhost/checkout/order_checkout_mock_03'));
    assert.equal(res.status, 302);
    const location = res.headers.get('location');
    assert.ok(location?.includes('/checkout/order_checkout_mock_03'));
  });

  test('bounces 302 straight back to persisted notes.returnOrigin when ?cf_return=true is hit', async () => {
    const { d1 } = getOrCreateNodeDatabase();
    await OrderRepository.create(d1, {
      orderId: 'order_checkout_bounce_04',
      deviceId: 'pi_kiosk_01',
      jobId: 'job_checkout_04',
      amountPaise: 200,
      commissionPaise: 10,
      currency: 'INR',
      notes: { returnOrigin: 'http://192.168.29.125:3000', gateway: 'mock' },
    });

    const res = await app.request(new Request('http://localhost/checkout/order_checkout_bounce_04?cf_return=true'));
    assert.equal(res.status, 302);
    assert.equal(
      res.headers.get('location'),
      'http://192.168.29.125:3000/?order_id=order_checkout_bounce_04&cf_return=true&cf_status=incomplete'
    );
  });

  test('returns JSON status on GET /checkout/:orderId/status, serves legal SPA, and keeps admin root disabled by default', async () => {
    const { d1 } = getOrCreateNodeDatabase();
    await OrderRepository.create(d1, {
      orderId: 'order_checkout_status_05',
      deviceId: 'pi_kiosk_01',
      jobId: 'job_checkout_05',
      amountPaise: 500,
      commissionPaise: 25,
      currency: 'INR',
      notes: { gateway: 'mock' },
    });
    await OrderRepository.updateStatus(d1, 'order_checkout_status_05', 'paid');

    const statusRes = await app.request(new Request('http://localhost/checkout/order_checkout_status_05/status'));
    assert.equal(statusRes.status, 200);
    const json = (await statusRes.json()) as any;
    assert.equal(json.status, 'paid');

    const termsRes = await app.request(new Request('http://localhost/legal/terms'));
    assert.equal(termsRes.status, 200);
    const termsHtml = await termsRes.text();
    assert.ok(termsHtml.includes('<div id="root"></div>'));

    const rootRes = await app.request(new Request('http://localhost/'));
    assert.equal(rootRes.status, 404);
  });
});
