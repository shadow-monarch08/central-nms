import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'http';
import crypto from 'crypto';
import { CashfreeAdapter } from '../src/adapters/gateways/cashfree.adapter';
import { GatewayFactory } from '../src/factories/gateway.factory';
import { OrderService } from '../src/app/services/order.service';
import { WebhookService } from '../src/app/services/webhook.service';
import { centralEscrowService } from '../src/app/services/centralEscrow.service';
import { getOrCreateNodeDatabase } from '../src/infrastructure/db/nodeDb';

describe('Cashfree Adapter (API v2023-08-01 Sandbox & Production Integration)', () => {
  let cfMockServer: http.Server;
  let cfMockPort: number;
  let lastRequestHeaders: http.IncomingHttpHeaders = {};
  let lastRequestUrl = '';
  let lastRequestBody: any = null;
  let mockOrderStatusResponse: { orderStatus: string; paymentStatus: string; paymentAmount?: number } = {
    orderStatus: 'PAID',
    paymentStatus: 'SUCCESS',
  };

  before(async () => {
    cfMockServer = http.createServer((req, res) => {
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
              cf_order_id: '21456789',
              order_id: lastRequestBody.order_id,
              order_amount: lastRequestBody.order_amount,
              order_currency: lastRequestBody.order_currency || 'INR',
              order_status: 'ACTIVE',
              payment_session_id: 'session_cf_test_token_xyz123',
              order_tags: lastRequestBody.order_tags,
            })
          );
          return;
        }

        if (req.url?.startsWith('/orders/') && req.url.endsWith('/payments') && req.method === 'GET') {
          const orderId = req.url.split('/')[2];
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(
            JSON.stringify([
              {
                cf_payment_id: 'cf_pay_998877',
                order_id: orderId,
                payment_status: mockOrderStatusResponse.paymentStatus,
                is_captured: mockOrderStatusResponse.paymentStatus === 'SUCCESS',
                payment_group: 'upi',
                payment_amount: mockOrderStatusResponse.paymentAmount ?? 4.0,
                payment_message: mockOrderStatusResponse.paymentStatus === 'USER_DROPPED' ? 'User closed UPI app' : 'OK',
              },
            ])
          );
          return;
        }

        if (req.url?.startsWith('/orders/') && req.method === 'GET' && !req.url.endsWith('/refunds')) {
          const orderId = req.url.split('/')[2];
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(
            JSON.stringify({
              cf_order_id: '21456789',
              order_id: orderId,
              order_amount: mockOrderStatusResponse.paymentAmount ?? 4.0,
              order_currency: 'INR',
              order_status: mockOrderStatusResponse.orderStatus,
            })
          );
          return;
        }

        if (req.url?.startsWith('/orders/') && req.url.endsWith('/refunds') && req.method === 'POST') {
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(
            JSON.stringify({
              cf_refund_id: '11325632',
              refund_id: lastRequestBody.refund_id,
              order_id: req.url.split('/')[2],
              refund_amount: lastRequestBody.refund_amount,
              refund_currency: 'INR',
              refund_status: 'SUCCESS',
            })
          );
          return;
        }

        res.writeHead(404);
        res.end(JSON.stringify({ message: 'Not found' }));
      });
    });

    await new Promise<void>((resolve) => {
      cfMockServer.listen(0, '127.0.0.1', () => {
        cfMockPort = (cfMockServer.address() as any).port;
        resolve();
      });
    });
  });

  after(async () => {
    centralEscrowService.clearAll();
    await new Promise<void>((resolve) => {
      cfMockServer.close(() => resolve());
    });
  });

  test('GatewayFactory resolves CashfreeAdapter when configured', () => {
    const adapter = GatewayFactory.getAdapter('cashfree');
    assert.equal(adapter.name, 'cashfree');
  });

  test('creates Cashfree order with x-api-version 2023-08-01, INR decimal conversion, and payment_session_id', async () => {
    const adapter = new CashfreeAdapter();

    const result = await adapter.createOrder(
      {
        amountInPaise: 1550, // ₹15.50
        currency: 'INR',
        jobId: 'job-cf-uuid-1234',
        kioskId: 'pi_kiosk_01',
        platformCommissionPaise: 31,
        notes: { tokenNumber: 4 },
      },
      {
        gatewayUrl: `http://127.0.0.1:${cfMockPort}`,
        centralPublicUrl: 'https://api.printpulse.test',
        clientId: 'TEST_CLIENT_ID_123',
        clientSecret: 'TEST_CLIENT_SECRET_ABC',
        cashfreeEnv: 'sandbox',
        easySplitEnabled: false,
      }
    );

    assert.ok(result.orderId.startsWith('cf_job-cf-uuid-1234_'));
    assert.equal(result.paymentSessionId, 'session_cf_test_token_xyz123');
    assert.equal(result.checkoutUrl, `https://api.printpulse.test/checkout/${result.orderId}`);
    assert.equal(result.amountInPaise, 1550);

    // Check headers
    assert.equal(lastRequestHeaders['x-api-version'], '2023-08-01');
    assert.equal(lastRequestHeaders['x-client-id'], 'TEST_CLIENT_ID_123');
    assert.equal(lastRequestHeaders['x-client-secret'], 'TEST_CLIENT_SECRET_ABC');

    // Check INR conversion & metadata
    assert.equal(lastRequestBody.order_amount, 15.5);
    assert.equal(lastRequestBody.order_tags.kioskId, 'pi_kiosk_01');
    assert.equal(lastRequestBody.order_tags.jobId, 'job-cf-uuid-1234');
    assert.equal(lastRequestBody.order_meta.notify_url, 'https://api.printpulse.test/api/v1/payments/webhook');
    assert.equal(lastRequestBody.order_meta.return_url, `https://api.printpulse.test/checkout/${result.orderId}?cf_return=true`);
    assert.equal(lastRequestBody.order_splits, undefined);
  });

  test('always routes order_meta.return_url through Central NMS domain and restricts payment_methods to upi', async () => {
    const adapter = new CashfreeAdapter();

    const httpsRes = await adapter.createOrder(
      {
        amountInPaise: 500,
        currency: 'INR',
        jobId: 'job_https_01',
        kioskId: 'pi_kiosk_01',
        platformCommissionPaise: 25,
        returnOrigin: 'https://random-tunnel.trycloudflare.com',
      },
      {
        gatewayUrl: `http://127.0.0.1:${cfMockPort}`,
        centralPublicUrl: 'https://api.printpulse.test',
        clientId: 'TEST_CLIENT_ID_123',
        clientSecret: 'TEST_CLIENT_SECRET_ABC',
        cashfreeEnv: 'sandbox',
      }
    );
    assert.equal(
      lastRequestBody.order_meta.return_url,
      `https://api.printpulse.test/checkout/${httpsRes.orderId}?cf_return=true`
    );
    assert.equal(lastRequestBody.order_meta.payment_methods, 'upi');

    const httpRes = await adapter.createOrder(
      {
        amountInPaise: 500,
        currency: 'INR',
        jobId: 'job_http_01',
        kioskId: 'pi_kiosk_01',
        platformCommissionPaise: 25,
        returnOrigin: 'http://192.168.29.125:3000',
      },
      {
        gatewayUrl: `http://127.0.0.1:${cfMockPort}`,
        centralPublicUrl: 'https://api.printpulse.test',
        clientId: 'TEST_CLIENT_ID_123',
        clientSecret: 'TEST_CLIENT_SECRET_ABC',
        cashfreeEnv: 'sandbox',
      }
    );
    assert.equal(
      lastRequestBody.order_meta.return_url,
      `https://api.printpulse.test/checkout/${httpRes.orderId}?cf_return=true`
    );
  });

  test('attaches Easy Split order_splits when easySplitEnabled is true and subMerchantId is set', async () => {
    const adapter = new CashfreeAdapter();

    await adapter.createOrder(
      {
        amountInPaise: 1000, // ₹10.00
        currency: 'INR',
        jobId: 'job_split_01',
        kioskId: 'pi_kiosk_split',
        subMerchantId: 'vendor_shop_08',
        platformCommissionPaise: 20, // ₹0.20 commission -> ₹9.80 vendor share
      },
      {
        gatewayUrl: `http://127.0.0.1:${cfMockPort}`,
        centralPublicUrl: 'https://api.printpulse.test',
        clientId: 'CF_LIVE_ID',
        clientSecret: 'CF_LIVE_SECRET',
        cashfreeEnv: 'production',
        easySplitEnabled: true,
      }
    );

    assert.ok(Array.isArray(lastRequestBody.order_splits));
    assert.equal(lastRequestBody.order_splits.length, 1);
    assert.equal(lastRequestBody.order_splits[0].vendor_id, 'vendor_shop_08');
    assert.equal(lastRequestBody.order_splits[0].amount, 9.8);
  });

  test('executes Cashfree refund against /orders/{orderId}/refunds in decimal INR', async () => {
    const adapter = new CashfreeAdapter();

    const res = await adapter.executeRefund(
      {
        orderId: 'cf_order_999',
        paymentId: '1453002795',
        amountInPaise: 850, // ₹8.50
        reason: 'PAPER_EMPTY',
      },
      {
        gatewayUrl: `http://127.0.0.1:${cfMockPort}`,
        clientId: 'TEST_CLIENT_ID_123',
        clientSecret: 'TEST_CLIENT_SECRET_ABC',
      }
    );

    assert.equal(lastRequestUrl, '/orders/cf_order_999/refunds');
    assert.equal(res.refundId, '11325632');
    assert.equal(res.status, 'processed');
    assert.equal(lastRequestBody.refund_amount, 8.5);
    assert.equal(lastRequestBody.refund_speed, 'STANDARD');
  });

  test('verifies Cashfree Base64 (timestamp + rawBody) webhook signature and authorizes printing', async () => {
    const { d1 } = getOrCreateNodeDatabase();
    const clientSecret = 'cf_secret_key_for_webhook_test';
    const tsMs = Date.now().toString();

    const cashfreeWebhook = {
      type: 'PAYMENT_SUCCESS_WEBHOOK',
      event_time: new Date().toISOString(),
      data: {
        order: {
          order_id: 'cf_ord_live_test_01',
          order_amount: 12.0,
          order_currency: 'INR',
          order_tags: {
            kioskId: 'pi_kiosk_cf_01',
            jobId: 'job_cf_001',
          },
        },
        payment: {
          cf_payment_id: '1453002795',
          payment_status: 'SUCCESS',
          payment_amount: 12.0,
          payment_currency: 'INR',
          payment_group: 'upi',
        },
      },
    };

    const rawBody = JSON.stringify(cashfreeWebhook);
    const rawBuffer = Buffer.from(rawBody, 'utf8');
    const signature = crypto
      .createHmac('sha256', clientSecret)
      .update(`${tsMs}${rawBody}`)
      .digest('base64');

    const result = await WebhookService.processWebhook(
      d1,
      rawBuffer,
      {
        'x-webhook-signature': signature,
        'x-webhook-timestamp': tsMs,
        'x-webhook-id': `cf_evt_${tsMs}`,
      },
      {
        secret: clientSecret,
        gatewayName: 'cashfree',
      }
    );

    assert.equal(result.statusCode, 200);
    assert.equal(result.body.status, 'ok');
    assert.equal(result.body.messageType, 'PAYMENT_AUTHORIZED');
  });

  test('integrates OrderService (saving paymentSessionId) and CentralEscrowService with Cashfree adapter', async () => {
    const { d1 } = getOrCreateNodeDatabase();

    const order = await OrderService.createOrder(
      d1,
      {
        kioskId: 'pi_kiosk_cf_integration',
        amountInPaise: 400, // ₹4.00
        jobId: 'job_cf_int_01',
      },
      {
        gatewayName: 'cashfree',
        gatewayUrl: `http://127.0.0.1:${cfMockPort}`,
        centralPublicUrl: 'https://api.printpulse.test',
        clientId: 'TEST_CLIENT_ID_123',
        clientSecret: 'TEST_CLIENT_SECRET_ABC',
      }
    );

    assert.ok(order.orderId.startsWith('cf_'));
    assert.equal(order.commission, 20); // 5% of 400

    mockOrderStatusResponse = { orderStatus: 'PAID', paymentStatus: 'SUCCESS', paymentAmount: 4.0 };
    const syncRes = await OrderService.syncOrderStatus(d1, order.orderId, {
      gatewayName: 'cashfree',
      gatewayUrl: `http://127.0.0.1:${cfMockPort}`,
      clientId: 'TEST_CLIENT_ID_123',
      clientSecret: 'TEST_CLIENT_SECRET_ABC',
    });
    assert.equal(syncRes?.status, 'paid');
    assert.equal(syncRes?.paymentId, 'cf_pay_998877');

    centralEscrowService.scheduleRefund({
      orderId: order.orderId,
      paymentId: '1453002795',
      amountInPaise: order.amount,
      delayMs: 600000,
      gatewayName: 'cashfree',
      adapterOptions: {
        gatewayUrl: `http://127.0.0.1:${cfMockPort}`,
        clientId: 'TEST_CLIENT_ID_123',
        clientSecret: 'TEST_CLIENT_SECRET_ABC',
      },
    });

    const refundRecord = await centralEscrowService.triggerRefundNow(
      order.orderId,
      `http://127.0.0.1:${cfMockPort}`,
      'cashfree',
      {
        clientId: 'TEST_CLIENT_ID_123',
        clientSecret: 'TEST_CLIENT_SECRET_ABC',
      }
    );

    assert.equal(refundRecord?.status, 'REFUNDED_VIA_GATEWAY');
    assert.equal(refundRecord?.gatewayRefundId, '11325632');
  });
});
