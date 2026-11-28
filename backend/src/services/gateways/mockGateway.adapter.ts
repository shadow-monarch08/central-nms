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
 * Adapter for the internal Mock Payment Gateway (Port 5001).
 */
export class MockGatewayAdapter implements IPaymentGatewayAdapter {
  public readonly name = 'mock';

  async createOrder(
    params: CreateGatewayOrderParams,
    options?: GatewayAdapterOptions
  ): Promise<GatewayOrderResult> {
    const gatewayUrl = options?.gatewayUrl || defaultCentralConfig.MOCK_GATEWAY_URL;

    const gatewayPayload = {
      amount: params.amountInPaise,
      currency: params.currency || 'INR',
      receipt: `rcpt_${params.jobId.trim()}`,
      notes: {
        ...(params.notes || {}),
        kioskId: params.kioskId.trim(),
        jobId: params.jobId.trim(),
        platformCommissionPaise: params.platformCommissionPaise,
        ...(params.subMerchantId ? { subMerchantId: params.subMerchantId } : {}),
      },
    };

    const gatewayResponse = await fetch(`${gatewayUrl}/v1/orders`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(gatewayPayload),
      signal: AbortSignal.timeout(5000),
    });

    if (!gatewayResponse.ok) {
      const errText = await gatewayResponse.text();
      const error: any = new Error(`Payment gateway rejected order creation: ${errText}`);
      error.statusCode = 502;
      error.gatewayStatus = gatewayResponse.status;
      error.details = errText;
      throw error;
    }

    const gatewayData = (await gatewayResponse.json()) as any;
    const orderId = gatewayData.orderId || gatewayData.id;
    const checkoutUrl = gatewayData.checkoutUrl || gatewayData.checkout_url;

    if (!orderId || !checkoutUrl) {
      const error: any = new Error('Payment gateway returned invalid order payload (missing orderId or checkoutUrl)');
      error.statusCode = 502;
      throw error;
    }

    return {
      orderId,
      amountInPaise: params.amountInPaise,
      currency: gatewayData.currency || params.currency || 'INR',
      checkoutUrl,
      rawResponse: gatewayData,
    };
  }

  async executeRefund(
    params: GatewayRefundParams,
    options?: GatewayAdapterOptions
  ): Promise<GatewayRefundResult> {
    const gatewayUrl = options?.gatewayUrl || defaultCentralConfig.MOCK_GATEWAY_URL;

    const response = await fetch(`${gatewayUrl}/v1/payments/${params.paymentId}/refund`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        amount: params.amountInPaise,
        reason: params.reason || 'HARDWARE_JAM',
      }),
      signal: AbortSignal.timeout(5000),
    });

    if (!response.ok) {
      const errText = await response.text().catch(() => 'Unknown error');
      const error: any = new Error(`Mock Gateway refund failed (${response.status}): ${errText}`);
      error.statusCode = 502;
      throw error;
    }

    const body = (await response.json()) as any;
    return {
      refundId: body.id || body.refundId || `rfnd_mock_${Date.now()}`,
      status: body.status === 'failed' ? 'failed' : 'processed',
      rawResponse: body,
    };
  }

  verifyWebhookSignature(
    rawBuffer: Buffer,
    headers: Record<string, string | string[] | undefined>,
    secret: string
  ): boolean {
    const sigHeader =
      headers['x-gateway-signature'] ||
      headers['x-razorpay-signature'] ||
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

    const eventIdHeader =
      headers['x-gateway-event-id'] ||
      headers['x-razorpay-event-id'] ||
      headers['x-event-id'];

    const rawEventId =
      (Array.isArray(eventIdHeader) ? eventIdHeader[0] : eventIdHeader) ||
      payload.event_id ||
      payload.eventId ||
      payload.paymentId ||
      payload.payload?.payment?.id ||
      payload.payload?.payment?.entity?.id ||
      payload.payload?.refund?.entity?.id;

    const eventId = typeof rawEventId === 'string' ? rawEventId.trim() : '';

    const kioskId =
      payload.kioskId ||
      payload.payload?.payment?.notes?.kioskId ||
      payload.payload?.payment?.entity?.notes?.kioskId ||
      payload.payload?.refund?.entity?.notes?.kioskId ||
      payload.notes?.kioskId;

    const jobId =
      payload.jobId ||
      payload.payload?.payment?.notes?.jobId ||
      payload.payload?.payment?.entity?.notes?.jobId ||
      payload.payload?.refund?.entity?.notes?.jobId ||
      payload.notes?.jobId;

    const orderId =
      payload.orderId ||
      payload.payload?.payment?.order_id ||
      payload.payload?.payment?.entity?.order_id ||
      payload.payload?.order?.entity?.id;

    const paymentId =
      payload.paymentId ||
      payload.payload?.payment?.id ||
      payload.payload?.payment?.entity?.id ||
      payload.payload?.refund?.entity?.payment_id;

    const amount =
      payload.amount ||
      payload.payload?.payment?.amount ||
      payload.payload?.payment?.entity?.amount ||
      payload.payload?.refund?.entity?.amount;

    const event = typeof payload.event === 'string' ? payload.event : '';
    const rawStatus =
      payload.status ||
      payload.payload?.payment?.status ||
      payload.payload?.payment?.entity?.status ||
      payload.payload?.refund?.entity?.status;

    const method =
      payload.method ||
      payload.payload?.payment?.method ||
      payload.payload?.payment?.entity?.method ||
      null;

    const fee =
      payload.fee ||
      payload.payload?.payment?.fee ||
      payload.payload?.payment?.entity?.fee ||
      null;

    const timestamp =
      payload.timestamp !== undefined
        ? payload.timestamp
        : payload.created_at !== undefined
        ? payload.created_at
        : payload.payload?.payment?.created_at !== undefined
        ? payload.payload.payment.created_at
        : payload.payload?.payment?.entity?.created_at !== undefined
        ? payload.payload.payment.entity.created_at
        : payload.payload?.refund?.entity?.created_at;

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
