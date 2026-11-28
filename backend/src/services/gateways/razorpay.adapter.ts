import { defaultCentralConfig } from '../../config/env';
import { hmacValidator } from '../hmacValidator.service';
import {
  IPaymentGatewayAdapter,
  CreateGatewayOrderParams,
  GatewayOrderResult,
  GatewayRefundParams,
  GatewayRefundResult,
  GatewayAdapterOptions,
  ParsedWebhookEvent,
} from './gateway.interface';

/**
 * Production & Sandbox Adapter for Razorpay Payment Gateway.
 * Plug-and-play switch between Test Mode (rzp_test_...) and Live Mode (rzp_live_...)
 * using identical code paths and API contracts.
 */
export class RazorpayAdapter implements IPaymentGatewayAdapter {
  public readonly name = 'razorpay';

  private getCredentials(options?: GatewayAdapterOptions) {
    const keyId = options?.keyId || defaultCentralConfig.RAZORPAY_KEY_ID || process.env.RAZORPAY_KEY_ID || '';
    const keySecret = options?.keySecret || defaultCentralConfig.RAZORPAY_KEY_SECRET || process.env.RAZORPAY_KEY_SECRET || '';
    const apiBaseUrl = (options?.gatewayUrl || defaultCentralConfig.RAZORPAY_API_BASE_URL || 'https://api.razorpay.com/v1').replace(/\/+$/, '');
    const centralPublicUrl = (options?.centralPublicUrl || defaultCentralConfig.CENTRAL_PUBLIC_URL || 'http://127.0.0.1:4000').replace(/\/+$/, '');
    const routeEnabled = options?.routeEnabled ?? defaultCentralConfig.RAZORPAY_ROUTE_ENABLED;

    if (!keyId || !keySecret) {
      const err: any = new Error('Razorpay credentials missing (RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET are required)');
      err.statusCode = 500;
      throw err;
    }

    const authToken = Buffer.from(`${keyId}:${keySecret}`).toString('base64');
    return { keyId, keySecret, apiBaseUrl, centralPublicUrl, routeEnabled, authToken };
  }

  async createOrder(
    params: CreateGatewayOrderParams,
    options?: GatewayAdapterOptions
  ): Promise<GatewayOrderResult> {
    const { apiBaseUrl, centralPublicUrl, routeEnabled, authToken } = this.getCredentials(options);

    // Razorpay strictly enforces a 40-character limit on the receipt field
    const receipt = `rcpt_${params.jobId.trim()}`.slice(0, 40);

    // Razorpay accepts flat string/number values in notes (up to 15 pairs)
    const cleanNotes: Record<string, string> = {};
    const rawNotes = {
      ...(params.notes || {}),
      kioskId: params.kioskId.trim(),
      jobId: params.jobId.trim(),
      platformCommissionPaise: String(params.platformCommissionPaise),
      ...(params.subMerchantId ? { subMerchantId: params.subMerchantId } : {}),
    };

    for (const [k, v] of Object.entries(rawNotes)) {
      if (v !== undefined && v !== null) {
        cleanNotes[k] = String(v).slice(0, 255);
      }
    }

    const razorpayPayload: Record<string, any> = {
      amount: params.amountInPaise,
      currency: params.currency || 'INR',
      receipt,
      notes: cleanNotes,
    };

    // Enable Razorpay Route (Marketplace split) when Route is active and device has linked account
    if (routeEnabled && params.subMerchantId && params.subMerchantId.startsWith('acc_')) {
      const merchantSharePaise = params.amountInPaise - params.platformCommissionPaise;
      if (merchantSharePaise > 0) {
        razorpayPayload.transfers = [
          {
            account: params.subMerchantId,
            amount: merchantSharePaise,
            currency: params.currency || 'INR',
            notes: {
              kioskId: params.kioskId.trim(),
              jobId: params.jobId.trim(),
            },
            on_hold: 0,
          },
        ];
      }
    }

    const response = await fetch(`${apiBaseUrl}/orders`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Basic ${authToken}`,
      },
      body: JSON.stringify(razorpayPayload),
      signal: AbortSignal.timeout(8000),
    });

    if (!response.ok) {
      const errText = await response.text();
      const error: any = new Error(`Razorpay rejected order creation (${response.status}): ${errText}`);
      error.statusCode = 502;
      error.gatewayStatus = response.status;
      error.details = errText;
      throw error;
    }

    const data = (await response.json()) as any;
    const orderId = data.id;

    if (!orderId) {
      const error: any = new Error('Razorpay returned invalid order response (missing id)');
      error.statusCode = 502;
      throw error;
    }

    // Hosted Checkout URL served directly by Central NMS
    const checkoutUrl = `${centralPublicUrl}/checkout/${orderId}`;

    return {
      orderId,
      amountInPaise: data.amount ?? params.amountInPaise,
      currency: data.currency || params.currency || 'INR',
      checkoutUrl,
      rawResponse: data,
    };
  }

  async executeRefund(
    params: GatewayRefundParams,
    options?: GatewayAdapterOptions
  ): Promise<GatewayRefundResult> {
    const { apiBaseUrl, routeEnabled, authToken } = this.getCredentials(options);

    const refundPayload: Record<string, any> = {
      amount: params.amountInPaise,
      speed: 'normal',
      notes: {
        reason: (params.reason || 'Print job interrupted').slice(0, 255),
        ...(params.notes || {}),
      },
    };

    // If order used Route transfers, instruct Razorpay to reverse transfers proportionally
    if (routeEnabled) {
      refundPayload.reverse_all = 1;
    }

    const response = await fetch(`${apiBaseUrl}/payments/${params.paymentId}/refund`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Basic ${authToken}`,
      },
      body: JSON.stringify(refundPayload),
      signal: AbortSignal.timeout(8000),
    });

    if (!response.ok) {
      const errText = await response.text().catch(() => 'Unknown error');
      const error: any = new Error(`Razorpay refund API error (${response.status}): ${errText}`);
      error.statusCode = 502;
      error.gatewayStatus = response.status;
      error.details = errText;
      throw error;
    }

    const body = (await response.json()) as any;
    const statusMap: Record<string, 'processed' | 'pending' | 'failed'> = {
      processed: 'processed',
      pending: 'pending',
      failed: 'failed',
    };

    return {
      refundId: body.id,
      status: statusMap[body.status] || 'processed',
      rawResponse: body,
    };
  }

  verifyWebhookSignature(
    rawBuffer: Buffer,
    headers: Record<string, string | string[] | undefined>,
    secret: string
  ): boolean {
    const sigHeader =
      headers['x-razorpay-signature'] ||
      headers['x-gateway-signature'] ||
      headers['x-signature'];
    const signature = (Array.isArray(sigHeader) ? sigHeader[0] : sigHeader) as string | undefined;

    if (!signature) return false;
    return hmacValidator.verifySignature(rawBuffer, signature, secret);
  }

  parseWebhook(
    rawBuffer: Buffer,
    headers: Record<string, string | string[] | undefined> = {}
  ): ParsedWebhookEvent {
    const payload = JSON.parse(rawBuffer.toString('utf8'));

    const rzpEventIdHeader = headers['x-razorpay-event-id'] || headers['x-gateway-event-id'] || headers['x-event-id'];
    const paymentEntity = payload.payload?.payment?.entity;
    const refundEntity = payload.payload?.refund?.entity;
    const orderEntity = payload.payload?.order?.entity;

    const rawEventId =
      (Array.isArray(rzpEventIdHeader) ? rzpEventIdHeader[0] : rzpEventIdHeader) ||
      payload.event_id ||
      payload.eventId ||
      refundEntity?.id ||
      paymentEntity?.id ||
      orderEntity?.id;

    const eventId = typeof rawEventId === 'string' ? rawEventId.trim() : '';

    const notes = paymentEntity?.notes || refundEntity?.notes || orderEntity?.notes || payload.notes || {};
    const kioskId = notes.kioskId || payload.kioskId;
    const jobId = notes.jobId || payload.jobId;

    const orderId = paymentEntity?.order_id || orderEntity?.id || payload.orderId;
    const paymentId = paymentEntity?.id || refundEntity?.payment_id || payload.paymentId;
    const amount = paymentEntity?.amount || refundEntity?.amount || orderEntity?.amount || payload.amount;

    const event = typeof payload.event === 'string' ? payload.event : '';
    const rawStatus = paymentEntity?.status || refundEntity?.status || payload.status;
    const method = paymentEntity?.method || payload.method || null;
    const fee = paymentEntity?.fee || payload.fee || null;

    const timestamp =
      payload.created_at ??
      paymentEntity?.created_at ??
      refundEntity?.created_at ??
      orderEntity?.created_at ??
      payload.timestamp;

    let normalizedStatus: 'captured' | 'failed' | 'refunded' | 'unknown' = 'unknown';

    const isRefundOrDispute =
      event !== '' &&
      (event.startsWith('refund.') ||
        event.startsWith('dispute.') ||
        event.startsWith('chargeback.') ||
        event.includes('refund'));

    if (isRefundOrDispute) {
      normalizedStatus = 'refunded';
    } else if (event === 'payment.failed' || rawStatus === 'failed') {
      normalizedStatus = 'failed';
    } else if (
      event === 'payment.captured' ||
      event === 'order.paid' ||
      (!event && rawStatus === 'captured')
    ) {
      normalizedStatus = 'captured';
    }

    return {
      event,
      eventId,
      orderId,
      paymentId,
      amount,
      kioskId,
      jobId,
      method,
      fee,
      status: normalizedStatus,
      rawStatus,
      timestamp,
      rawPayload: payload,
    };
  }
}
