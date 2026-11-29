import { Context } from 'hono';
import { Bindings, Variables } from '../../config/env';
import { OrderService, OrderServiceOptions } from '../services/order.service';
import { OrderCreateRequest } from '../types/payment.types';

function extractGatewayOptions(c: Context<{ Bindings: Bindings; Variables: Variables }>): OrderServiceOptions {
  return {
    gatewayName: (c.env?.PAYMENT_GATEWAY as string) || undefined,
    gatewayUrl: (c.env?.MOCK_GATEWAY_URL as string) || undefined,
    centralPublicUrl: (c.env?.CENTRAL_PUBLIC_URL as string) || undefined,
    keyId: (c.env?.RAZORPAY_KEY_ID as string) || undefined,
    keySecret: (c.env?.RAZORPAY_KEY_SECRET as string) || undefined,
    routeEnabled:
      c.env?.RAZORPAY_ROUTE_ENABLED !== undefined
        ? String(c.env.RAZORPAY_ROUTE_ENABLED) === 'true'
        : undefined,
    clientId: (c.env?.CASHFREE_CLIENT_ID as string) || undefined,
    clientSecret: (c.env?.CASHFREE_CLIENT_SECRET as string) || undefined,
    cashfreeEnv:
      c.env?.CASHFREE_ENV !== undefined
        ? String(c.env.CASHFREE_ENV).toLowerCase() === 'production'
          ? 'production'
          : 'sandbox'
        : undefined,
    easySplitEnabled:
      c.env?.CASHFREE_EASY_SPLIT_ENABLED !== undefined
        ? String(c.env.CASHFREE_EASY_SPLIT_ENABLED) === 'true'
        : undefined,
    paymentMethods:
      c.env?.CASHFREE_PAYMENT_METHODS !== undefined
        ? String(c.env.CASHFREE_PAYMENT_METHODS)
        : undefined,
    commissionPercent:
      c.env?.COMMISSION_PERCENT !== undefined && !isNaN(Number(c.env.COMMISSION_PERCENT))
        ? Number(c.env.COMMISSION_PERCENT)
        : undefined,
    commissionMaxCapPaise:
      c.env?.COMMISSION_MAX_CAP_PAISE !== undefined && !isNaN(Number(c.env.COMMISSION_MAX_CAP_PAISE))
        ? Number(c.env.COMMISSION_MAX_CAP_PAISE)
        : undefined,
  };
}

export class OrderController {
  static async createOrder(c: Context<{ Bindings: Bindings; Variables: Variables }>) {
    let body: Partial<OrderCreateRequest>;
    try {
      body = await c.req.json<OrderCreateRequest>();
    } catch {
      return c.json({ error: 'Malformed JSON payload' }, 400);
    }

    if (!body) {
      return c.json({ error: 'Request body is required' }, 400);
    }

    const { kioskId, amountInPaise, jobId, notes, currency, returnOrigin } = body;

    if (!kioskId || typeof kioskId !== 'string' || kioskId.trim() === '') {
      return c.json({ error: 'kioskId is required and must be a non-empty string' }, 400);
    }

    const authedDeviceId = c.get('deviceId');
    if (authedDeviceId && authedDeviceId !== kioskId.trim()) {
      return c.json({ error: 'Forbidden: authenticated deviceId does not match kioskId' }, 403);
    }

    if (
      amountInPaise === undefined ||
      amountInPaise === null ||
      typeof amountInPaise !== 'number' ||
      !Number.isInteger(amountInPaise) ||
      amountInPaise <= 0
    ) {
      return c.json(
        { error: 'amountInPaise is required and must be a positive integer in paise (e.g., 800 for ₹8.00)' },
        400
      );
    }

    if (!jobId || typeof jobId !== 'string' || jobId.trim() === '') {
      return c.json({ error: 'jobId is required and must be a non-empty string' }, 400);
    }

    if (notes !== undefined && notes !== null && (typeof notes !== 'object' || Array.isArray(notes))) {
      return c.json({ error: 'notes must be an object if provided' }, 400);
    }

    if (currency !== undefined && currency !== null) {
      if (typeof currency !== 'string' || currency.trim() === '') {
        return c.json({ error: 'currency must be a non-empty string if provided' }, 400);
      }
    }

    let safeReturnOrigin: string | undefined;
    if (typeof returnOrigin === 'string' && returnOrigin.trim() !== '') {
      try {
        const parsed = new URL(returnOrigin.trim());
        if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
          safeReturnOrigin = parsed.origin;
        }
      } catch {
        // Ignore invalid returnOrigin
      }
    }

    try {
      const result = await OrderService.createOrder(
        c.env?.DB,
        {
          kioskId: kioskId.trim(),
          amountInPaise,
          jobId: jobId.trim(),
          notes: notes || undefined,
          currency: currency?.trim() || undefined,
          returnOrigin: safeReturnOrigin,
        },
        extractGatewayOptions(c)
      );

      return c.json(result, 201);
    } catch (err: any) {
      const statusCode = err.statusCode || 502;
      return c.json(
        {
          error: err.message || 'Failed to communicate with payment gateway',
          statusCode: err.gatewayStatus,
          details: err.details,
        },
        statusCode as any
      );
    }
  }

  static async syncOrder(c: Context<{ Bindings: Bindings; Variables: Variables }>) {
    const orderId = (c.req.param('orderId') || '').trim();
    if (!orderId) {
      return c.json({ error: 'orderId parameter is required' }, 400);
    }

    try {
      const syncResult = await OrderService.syncOrderStatus(c.env?.DB, orderId, extractGatewayOptions(c));
      if (!syncResult) {
        return c.json({ error: 'Order not found' }, 404);
      }

      const authedDeviceId = c.get('deviceId');
      if (authedDeviceId && authedDeviceId !== syncResult.kioskId) {
        return c.json({ error: 'Forbidden: authenticated deviceId does not own this order' }, 403);
      }

      return c.json(syncResult, 200);
    } catch (err: any) {
      const statusCode = err.statusCode || 502;
      return c.json(
        {
          error: err.message || 'Failed to reconcile order status with gateway',
          statusCode: err.gatewayStatus,
        },
        statusCode as any
      );
    }
  }
}
