import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'http';
import crypto from 'crypto';
import { RazorpayAdapter } from '../src/adapters/gateways/razorpay.adapter';
import { GatewayFactory } from '../src/factories/gateway.factory';
import { OrderService } from '../src/app/services/order.service';
import { WebhookService } from '../src/app/services/webhook.service';
import { centralEscrowService } from '../src/app/services/centralEscrow.service';
import { defaultCentralConfig } from '../src/config/env';
import { getOrCreateNodeDatabase } from '../src/infrastructure/db/nodeDb';

describe('Razorpay Adapter & Sandbox/Live Plug-and-Play Integration', () => {
  let rzpMockServer: http.Server;
  let rzpMockPort: number;
  let lastRequestHeaders: http.IncomingHttpHeaders = {};
  let lastRequestUrl = '';
  let lastRequestBody: any = null;

  before(async () => {
    rzpMockServer = http.createServer((req, res) => {
      lastRequestHeaders = req.headers;
      lastRequestUrl = req.url || '';

      let body = '';
      req.on('data', (chunk) => {
        body += chunk;
      });
      req.on('end', () => {
        try {
          lastRequestBody = body ? JSON.parse(body) : null;
        } catch {
          lastRequestBody = body;
        }

        if (req.url === '/orders' && req.method === 'POST') {
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(
            JSON.stringify({
              id: 'order_RzpTest123456',
              entity: 'order',
              amount: lastRequestBody.amount,
              currency: lastRequestBody.currency || 'INR',
              receipt: lastRequestBody.receipt,
              status: 'created',
              notes: lastRequestBody.notes,
              created_at: Math.floor(Date.now() / 1000),
            })
          );
          return;
        }

        if (req.url?.startsWith('/payments/') && req.url.endsWith('/refund') && req.method === 'POST') {
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(
            JSON.stringify({
              id: 'rfnd_RzpTest999888',
              entity: 'refund',
              amount: lastRequestBody.amount,
              currency: 'INR',
              payment_id: 'pay_RzpTest777',
              status: 'processed',
              created_at: Math.floor(Date.now() / 1000),
            })
          );
          return;
        }

        res.writeHead(404);
        res.end(JSON.stringify({ error: 'Not found' }));
      });
    });

    await new Promise<void>((resolve) => {
      rzpMockServer.listen(0, '127.0.0.1', () => {
        rzpMockPort = (rzpMockServer.address() as any).port;
        resolve();
      });
    });
  });

  after(async () => {
    centralEscrowService.clearAll();
    await new Promise<void>((resolve) => {
      rzpMockServer.close(() => resolve());
    });
  });

  test('GatewayFactory resolves RazorpayAdapter when configured', () => {
    const adapter = GatewayFactory.getAdapter('razorpay');
    assert.equal(adapter.name, 'razorpay');
    const mockAdapter = GatewayFactory.getAdapter('mock');
    assert.equal(mockAdapter.name, 'mock');
  });

  test('creates Razorpay order with Basic Auth, <= 40 char receipt, and hosted checkout URL', async () => {
    const adapter = new RazorpayAdapter();
    const longUuidJob = '68727678-2c72-4721-94f9-21286dfd5057-extra';

    const result = await adapter.createOrder(
      {
        amountInPaise: 1500,
        currency: 'INR',
        jobId: longUuidJob,
        kioskId: 'pi_kiosk_01',
        platformCommissionPaise: 30,
        notes: { tokenNumber: 5 },
      },
      {
        gatewayUrl: `http://127.0.0.1:${rzpMockPort}`,
        centralPublicUrl: 'https://api.printpulse.test',
        keyId: 'rzp_test_key123',
        keySecret: 'rzp_secret_abc',
        routeEnabled: false,
      }
    );

    assert.equal(result.orderId, 'order_RzpTest123456');
    assert.equal(result.checkoutUrl, 'https://api.printpulse.test/checkout/order_RzpTest123456');
    assert.equal(result.amountInPaise, 1500);

    // Verify Basic Auth Header
    const expectedAuth = 'Basic ' + Buffer.from('rzp_test_key123:rzp_secret_abc').toString('base64');
    assert.equal(lastRequestHeaders.authorization, expectedAuth);

    // Verify Razorpay 40-char receipt constraint
    assert.ok(lastRequestBody.receipt.length <= 40);
    assert.equal(lastRequestBody.transfers, undefined);
  });

  test('attaches Razorpay Route transfers array when routeEnabled is true and subMerchantId begins with acc_', async () => {
    const adapter = new RazorpayAdapter();
    await adapter.createOrder(
      {
        amountInPaise: 1000,
        currency: 'INR',
        jobId: 'job_route_01',
        kioskId: 'pi_kiosk_route',
        subMerchantId: 'acc_KioskShop08_xyz',
        platformCommissionPaise: 20,
      },
      {
        gatewayUrl: `http://127.0.0.1:${rzpMockPort}`,
        centralPublicUrl: 'https://api.printpulse.test',
        keyId: 'rzp_live_key',
        keySecret: 'rzp_live_secret',
        routeEnabled: true,
      }
    );

    assert.ok(Array.isArray(lastRequestBody.transfers));
    assert.equal(lastRequestBody.transfers.length, 1);
    assert.equal(lastRequestBody.transfers[0].account, 'acc_KioskShop08_xyz');
    assert.equal(lastRequestBody.transfers[0].amount, 980); // 1000 - 20 commission
    assert.equal(lastRequestBody.transfers[0].currency, 'INR');
  });

  test('executes Razorpay refund API with reverse_all when routeEnabled is true', async () => {
    const adapter = new RazorpayAdapter();
    const res = await adapter.executeRefund(
      {
        paymentId: 'pay_RzpTest777',
        amountInPaise: 1000,
        reason: 'OUT_OF_PAPER',
      },
      {
        gatewayUrl: `http://127.0.0.1:${rzpMockPort}`,
        keyId: 'rzp_test_key123',
        keySecret: 'rzp_secret_abc',
        routeEnabled: true,
      }
    );

    assert.equal(lastRequestUrl, '/payments/pay_RzpTest777/refund');
    assert.equal(res.refundId, 'rfnd_RzpTest999888');
    assert.equal(res.status, 'processed');
    assert.equal(lastRequestBody.amount, 1000);
    assert.equal(lastRequestBody.reverse_all, 1);
  });

  test('verifies and parses authentic Razorpay webhook payload via WebhookService', async () => {
    const { d1 } = getOrCreateNodeDatabase();
    const secret = 'rzp_webhook_secret_2026';
    const nowSec = Math.floor(Date.now() / 1000);

    const razorpayWebhook = {
      entity: 'event',
      account_id: 'acc_master_001',
      event: 'payment.captured',
      contains: ['payment'],
      created_at: nowSec,
      payload: {
        payment: {
          entity: {
            id: 'pay_RzpReal001',
            entity: 'payment',
            amount: 1200,
            currency: 'INR',
            status: 'captured',
            order_id: 'order_RzpTest123456',
            method: 'upi',
            fee: 24,
            notes: {
              kioskId: 'pi_kiosk_01',
              jobId: 'job_rzp_001',
            },
            created_at: nowSec,
          },
        },
      },
    };

    const rawBuffer = Buffer.from(JSON.stringify(razorpayWebhook), 'utf8');
    const signature = crypto.createHmac('sha256', secret).update(rawBuffer).digest('hex');

    const result = await WebhookService.processWebhook(
      d1,
      rawBuffer,
      {
        'x-razorpay-signature': signature,
        'x-razorpay-event-id': `evt_rzp_${Date.now()}`,
      },
      {
        secret,
        gatewayName: 'razorpay',
      }
    );

    assert.equal(result.statusCode, 200);
    assert.equal(result.body.status, 'ok');
    assert.equal(result.body.messageType, 'PAYMENT_AUTHORIZED');
  });

  test('integrates OrderService and CentralEscrowService cleanly with Razorpay adapter', async () => {
    const { d1 } = getOrCreateNodeDatabase();

    const order = await OrderService.createOrder(
      d1,
      {
        kioskId: 'pi_kiosk_integration',
        amountInPaise: 500,
        jobId: 'job_rzp_int_01',
      },
      {
        gatewayName: 'razorpay',
        gatewayUrl: `http://127.0.0.1:${rzpMockPort}`,
        centralPublicUrl: 'https://api.printpulse.test',
        keyId: 'rzp_test_key123',
        keySecret: 'rzp_secret_abc',
      }
    );

    assert.equal(order.orderId, 'order_RzpTest123456');
    assert.equal(order.commission, 25); // 5% of 500

    // Now simulate escrow refund using Razorpay adapter
    centralEscrowService.scheduleRefund({
      orderId: order.orderId,
      paymentId: 'pay_RzpTest777',
      amountInPaise: order.amount,
      delayMs: 600000,
      gatewayName: 'razorpay',
      adapterOptions: {
        gatewayUrl: `http://127.0.0.1:${rzpMockPort}`,
        keyId: 'rzp_test_key123',
        keySecret: 'rzp_secret_abc',
      },
    });

    const refundRecord = await centralEscrowService.triggerRefundNow(
      order.orderId,
      `http://127.0.0.1:${rzpMockPort}`,
      'razorpay',
      {
        keyId: 'rzp_test_key123',
        keySecret: 'rzp_secret_abc',
      }
    );

    assert.equal(refundRecord?.status, 'REFUNDED_VIA_GATEWAY');
    assert.equal(refundRecord?.gatewayRefundId, 'rfnd_RzpTest999888');
  });
});
