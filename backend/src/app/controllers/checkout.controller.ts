import { Context } from 'hono';
import { Bindings, getConfig } from '../../config/env';
import { DeviceRepository } from '../../infrastructure/db/repositories/device.repo';
import { OrderRepository } from '../../infrastructure/db/repositories/order.repo';
import { serveFrontendIndexHtml } from '../../infrastructure/runtime/staticAssets';
import { OrderService } from '../services/order.service';
import { buildKioskReturnUrl } from '../views/checkout.view';

function parseSafeReturnOrigin(rawOrigin: unknown): string | null {
  if (typeof rawOrigin !== 'string' || rawOrigin.trim() === '') return null;
  try {
    const parsed = new URL(rawOrigin.trim());
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.origin;
    }
  } catch {
    // Ignore malformed returnOrigin
  }
  return null;
}

function parseNotes(notesJson?: string | null): Record<string, any> {
  if (!notesJson) return {};
  try {
    return JSON.parse(notesJson) || {};
  } catch {
    return {};
  }
}

export class CheckoutController {
  /**
   * Returns sanitized checkout session metadata JSON for the React Checkout UI
   * at GET /checkout/:orderId/session and GET /api/v1/checkout/:orderId.
   */
  static async getSession(c: Context<{ Bindings: Bindings }>) {
    const orderId = (c.req.param('orderId') || '').trim();
    const db = c.env?.DB;
    const config = getConfig(c.env);

    if (!orderId || !db) {
      return c.json(
        {
          success: false,
          code: 'NOT_FOUND',
          error: 'Order not found',
          message: 'Invalid checkout session or database unavailable.',
        },
        404
      );
    }

    const order = await OrderRepository.findById(db, orderId);
    if (!order) {
      return c.json(
        {
          success: false,
          code: 'NOT_FOUND',
          error: 'Order not found',
          message: `Order "${orderId}" does not exist.`,
        },
        404
      );
    }

    const device = await DeviceRepository.findById(db, order.device_id);
    const notes = parseNotes(order.notes_json);
    const safeReturnOrigin = parseSafeReturnOrigin(notes.returnOrigin);
    const gateway: 'cashfree' | 'razorpay' | 'mock' =
      config.PAYMENT_GATEWAY === 'cashfree' || config.PAYMENT_GATEWAY === 'razorpay'
        ? config.PAYMENT_GATEWAY
        : 'mock';

    const isTestMode =
      gateway === 'cashfree'
        ? config.CASHFREE_ENV !== 'production'
        : gateway === 'razorpay'
        ? config.RAZORPAY_KEY_ID.startsWith('rzp_test_')
        : true;

    const tokenDisplay = notes.tokenNumber
      ? `Token #${String(notes.tokenNumber).padStart(2, '0')}`
      : 'Print Job';

    return c.json({
      success: true,
      orderId: order.order_id,
      status: order.status,
      orderStatus: order.status,
      amountPaise: order.amount_paise,
      amountInr: (order.amount_paise / 100).toFixed(2),
      currency: order.currency || 'INR',
      tokenDisplay,
      deviceId: order.device_id,
      shopName: device?.shop_name || 'PrintPulse',
      gateway,
      isTestMode,
      paymentSessionId: gateway === 'cashfree' && notes.paymentSessionId ? String(notes.paymentSessionId) : null,
      razorpayKeyId: gateway === 'razorpay' && config.RAZORPAY_KEY_ID ? config.RAZORPAY_KEY_ID : null,
      returnOrigin: safeReturnOrigin,
    });
  }

  /**
   * Handles GET /checkout/:orderId:
   * - Reconciles Cashfree on ?cf_return=true and bounces cleanly via 302 to Pi returnOrigin.
   * - Redirects already-paid or mock orders immediately via 302.
   * - Serves the unified React Checkout SPA shell for interactive UPI/Razorpay checkout.
   */
  static async renderCheckout(c: Context<{ Bindings: Bindings }>) {
    const orderId = (c.req.param('orderId') || '').trim();
    const cfReturn = c.req.query('cf_return') === 'true';
    const db = c.env?.DB;
    const config = getConfig(c.env);

    if (!orderId || !db) {
      return serveFrontendIndexHtml(c, 404);
    }

    const order = await OrderRepository.findById(db, orderId);
    if (!order) {
      return serveFrontendIndexHtml(c, 404);
    }

    const notes = parseNotes(order.notes_json);
    const safeReturnOrigin = parseSafeReturnOrigin(notes.returnOrigin);

    if (cfReturn) {
      let resolvedPaid = order.status === 'paid';
      try {
        const syncResult = await OrderService.syncOrderStatus(db, orderId, {
          gatewayName: config.PAYMENT_GATEWAY || undefined,
          gatewayUrl: c.env?.MOCK_GATEWAY_URL ? String(c.env.MOCK_GATEWAY_URL) : undefined,
          centralPublicUrl: config.CENTRAL_PUBLIC_URL,
          clientId: config.CASHFREE_CLIENT_ID || undefined,
          clientSecret: config.CASHFREE_CLIENT_SECRET || undefined,
          cashfreeEnv: config.CASHFREE_ENV,
          paymentMethods: config.CASHFREE_PAYMENT_METHODS,
        });
        if (syncResult?.status === 'paid') {
          resolvedPaid = true;
        }
      } catch {
        // Non-fatal: continue bouncing back to Pi where poll/sync will retry
      }

      if (safeReturnOrigin) {
        return c.redirect(
          buildKioskReturnUrl(safeReturnOrigin, order.order_id, resolvedPaid ? 'paid' : 'incomplete'),
          302
        );
      }

      return serveFrontendIndexHtml(c, 200);
    }

    if (order.status === 'paid') {
      if (safeReturnOrigin) {
        return c.redirect(buildKioskReturnUrl(safeReturnOrigin, order.order_id, 'paid'), 302);
      }
      return serveFrontendIndexHtml(c, 200);
    }

    if (config.PAYMENT_GATEWAY === 'mock') {
      const mockTarget = `${config.MOCK_GATEWAY_URL.replace(/\/+$/, '')}/checkout/${encodeURIComponent(orderId)}`;
      return c.redirect(mockTarget, 302);
    }

    return serveFrontendIndexHtml(c, 200);
  }

  /**
   * Lightweight status polling endpoint for the Central Checkout page (GET /checkout/:orderId/status).
   */
  static async getStatus(c: Context<{ Bindings: Bindings }>) {
    const orderId = (c.req.param('orderId') || '').trim();
    const db = c.env?.DB;
    const config = getConfig(c.env);

    if (!orderId || !db) {
      return c.json({ error: 'Order not found' }, 404);
    }

    try {
      const syncResult = await OrderService.syncOrderStatus(db, orderId, {
        gatewayName: config.PAYMENT_GATEWAY || undefined,
        gatewayUrl: c.env?.MOCK_GATEWAY_URL ? String(c.env.MOCK_GATEWAY_URL) : undefined,
        centralPublicUrl: config.CENTRAL_PUBLIC_URL,
        clientId: config.CASHFREE_CLIENT_ID || undefined,
        clientSecret: config.CASHFREE_CLIENT_SECRET || undefined,
        cashfreeEnv: config.CASHFREE_ENV,
      });
      if (!syncResult) {
        return c.json({ error: 'Order not found' }, 404);
      }
      return c.json({
        orderId: syncResult.orderId,
        status: syncResult.status,
        orderStatus: syncResult.orderStatus,
      });
    } catch {
      return c.json({ orderId, status: 'pending' });
    }
  }
}
