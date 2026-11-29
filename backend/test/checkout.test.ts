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

  test('returns 404 HTML when orderId does not exist', async () => {
    const res = await app.request(new Request('http://localhost/checkout/non_existent_order_999'));
    assert.equal(res.status, 404);
    const html = await res.text();
    assert.ok(html.includes('Order Not Found'));
  });

  test('renders Cashfree JS SDK v3 Checkout HTML when PAYMENT_GATEWAY=cashfree', async () => {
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

    const res = await app.request(new Request('http://localhost/checkout/order_checkout_cf_01'));
    assert.equal(res.status, 200);
    const html = await res.text();

    assert.ok(html.includes('https://sdk.cashfree.com/js/v3/cashfree.js'));
    assert.ok(html.includes('session_cf_live_test_999'));
    assert.ok(html.includes('₹10.00'));
    assert.ok(html.includes('SANDBOX TEST MODE'));
    assert.ok(html.includes('Token #03'));
    assert.ok(html.includes("cashfree.create('upiApp'"));
    assert.ok(html.includes("cashfree.create('upiQr'"));
    assert.ok(html.includes("cashfree.create('upiCollect'"));
    assert.ok(html.includes('/legal/terms'));
    assert.ok(html.includes('/legal/refunds'));
  });

  test('renders Razorpay Standard Checkout HTML when PAYMENT_GATEWAY=razorpay', async () => {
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
    const html = await res.text();

    assert.ok(html.includes('https://checkout.razorpay.com/v1/checkout.js'));
    assert.ok(html.includes('rzp_test_sandbox_id'));
    assert.ok(html.includes('order_checkout_rzp_01'));
    assert.ok(html.includes('₹15.00'));
    assert.ok(html.includes('SANDBOX TEST MODE'));
    assert.ok(html.includes('Token #07'));
  });

  test('renders Payment Completed confirmation when order status is paid', async () => {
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
    const html = await res.text();
    assert.ok(html.includes('Payment Completed'));
    assert.ok(html.includes('₹6.00'));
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

  test('returns JSON status on GET /checkout/:orderId/status and serves compliance pages', async () => {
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
    assert.ok(termsHtml.includes('TERMS &amp; CONDITIONS'));
  });
});
