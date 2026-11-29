import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { getOrCreateNodeDatabase } from '../src/infrastructure/db/nodeDb';
import { DeviceRepository } from '../src/infrastructure/db/repositories/device.repo';
import { OrderRepository } from '../src/infrastructure/db/repositories/order.repo';
import { PaymentRepository } from '../src/infrastructure/db/repositories/payment.repo';

describe('Database Repositories & Foreign Key Integrity', () => {
  const { d1 } = getOrCreateNodeDatabase();

  test('ensureDeviceExists creates a new stub device if non-existent, and is idempotent', async () => {
    const deviceId = `kiosk_test_ensure_${Date.now()}`;
    const dev1 = await DeviceRepository.ensureDeviceExists(d1, deviceId);
    assert.equal(dev1.device_id, deviceId);
    assert.equal(dev1.claim_status, 'CLAIMED');

    // Calling again returns existing record without error
    const dev2 = await DeviceRepository.ensureDeviceExists(d1, deviceId);
    assert.equal(dev2.device_id, deviceId);
  });

  test('OrderRepository.create successfully auto-ensures device and inserts platform_order', async () => {
    const deviceId = `kiosk_ord_repo_${Date.now()}`;
    const orderId = `ord_repo_${Date.now()}`;

    const order = await OrderRepository.create(d1, {
      orderId,
      deviceId,
      jobId: 'job_repo_01',
      amountPaise: 1500,
      commissionPaise: 30,
      currency: 'INR',
      checkoutUrl: `http://127.0.0.1:5001/checkout/${orderId}`,
      notes: { item: 'flyers' },
    });

    assert.equal(order.order_id, orderId);
    assert.equal(order.device_id, deviceId);
    assert.equal(order.amount_paise, 1500);
    assert.equal(order.commission_paise, 30);
    assert.equal(order.status, 'created');

    // Query back
    const retrieved = await OrderRepository.findById(d1, orderId);
    assert.notEqual(retrieved, null);
    assert.equal(retrieved!.order_id, orderId);

    // Update status
    await OrderRepository.updateStatus(d1, orderId, 'paid');
    const updated = await OrderRepository.findById(d1, orderId);
    assert.equal(updated!.status, 'paid');
  });

  test('OrderRepository.create is idempotent on conflict', async () => {
    const deviceId = `kiosk_ord_dup_${Date.now()}`;
    const orderId = `ord_repo_dup_${Date.now()}`;

    const order1 = await OrderRepository.create(d1, {
      orderId,
      deviceId,
      jobId: 'job_repo_dup',
      amountPaise: 800,
      commissionPaise: 16,
      checkoutUrl: 'http://localhost/first',
    });
    assert.equal(order1.checkout_url, 'http://localhost/first');

    // Re-insert same orderId with updated checkoutUrl
    const order2 = await OrderRepository.create(d1, {
      orderId,
      deviceId,
      jobId: 'job_repo_dup',
      amountPaise: 800,
      commissionPaise: 16,
      checkoutUrl: 'http://localhost/second',
    });
    assert.equal(order2.checkout_url, 'http://localhost/second');
  });

  test('PaymentRepository.create auto-ensures device & order and satisfies foreign keys', async () => {
    const deviceId = `kiosk_pay_repo_${Date.now()}`;
    const orderId = `ord_for_pay_${Date.now()}`;
    const paymentId = `pay_repo_${Date.now()}`;

    const payment = await PaymentRepository.create(d1, {
      paymentId,
      orderId,
      deviceId,
      amountPaise: 2500,
      status: 'captured',
      method: 'upi',
      gatewayFeePaise: 50,
      rawPayload: { simulated: true },
    });

    assert.equal(payment.payment_id, paymentId);
    assert.equal(payment.orderId || (payment as any).order_id, orderId);
    assert.equal(payment.status, 'captured');
    assert.equal(payment.amountPaise || (payment as any).amount_paise, 2500);

    const retrieved = await PaymentRepository.findById(d1, paymentId);
    assert.notEqual(retrieved, null);
    assert.equal(retrieved!.payment_id, paymentId);

    // Update status
    await PaymentRepository.updateStatus(d1, paymentId, 'refunded');
    const updated = await PaymentRepository.findById(d1, paymentId);
    assert.equal(updated!.status, 'refunded');
  });

  test('PaymentRepository.create is idempotent on conflict', async () => {
    const deviceId = `kiosk_pay_dup_${Date.now()}`;
    const orderId = `ord_for_dup_pay_${Date.now()}`;
    const paymentId = `pay_dup_${Date.now()}`;

    const pay1 = await PaymentRepository.create(d1, {
      paymentId,
      orderId,
      deviceId,
      amountPaise: 1000,
      status: 'captured',
      method: 'card',
    });
    assert.equal(pay1.status, 'captured');

    // Re-insert same paymentId with status refunded
    const pay2 = await PaymentRepository.create(d1, {
      paymentId,
      orderId,
      deviceId,
      amountPaise: 1000,
      status: 'refunded',
      method: 'card',
    });
    assert.equal(pay2.status, 'refunded');
  });
});
