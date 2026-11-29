import crypto from 'crypto';
import { defaultCentralConfig } from '../../config/env';
import { GatewayError, InternalServerError, ValidationError } from '../../app/utils/errors';
import {
  IPaymentGatewayAdapter,
  CreateGatewayOrderParams,
  GatewayOrderResult,
  GatewayOrderStatusResult,
  GatewayRefundParams,
  GatewayRefundResult,
  GatewayAdapterOptions,
  ParsedWebhookEvent,
} from './gateway.interface';

/**
 * Production & Sandbox Adapter for Cashfree Payment Gateway (API v2023-08-01).
 * Handles decimal INR conversion, Base64 (timestamp + rawBody) webhook signatures,
 * payment_session_id checkout flow, and Easy Split vendor routing.
 */
export class CashfreeAdapter implements IPaymentGatewayAdapter {
  public readonly name = 'cashfree';
  private readonly apiVersion = '2023-08-01';

  private getCredentials(options?: GatewayAdapterOptions) {
    const clientId =
      options?.clientId ||
      defaultCentralConfig.CASHFREE_CLIENT_ID ||
      process.env.CASHFREE_CLIENT_ID ||
      '';
    const clientSecret =
      options?.clientSecret ||
      defaultCentralConfig.CASHFREE_CLIENT_SECRET ||
      process.env.CASHFREE_CLIENT_SECRET ||
      '';
    const env = options?.cashfreeEnv || defaultCentralConfig.CASHFREE_ENV || 'sandbox';

    const defaultApiBase =
      env === 'production'
        ? 'https://api.cashfree.com/pg'
        : 'https://sandbox.cashfree.com/pg';

    const apiBaseUrl = (
      options?.gatewayUrl ||
      defaultCentralConfig.CASHFREE_API_BASE_URL ||
      process.env.CASHFREE_API_BASE_URL ||
      defaultApiBase
    ).replace(/\/+$/, '');

    const centralPublicUrl = (
      options?.centralPublicUrl ||
      defaultCentralConfig.CENTRAL_PUBLIC_URL ||
      process.env.CENTRAL_PUBLIC_URL ||
      'http://127.0.0.1:4000'
    ).replace(/\/+$/, '');

    const easySplitEnabled =
      options?.easySplitEnabled ?? defaultCentralConfig.CASHFREE_EASY_SPLIT_ENABLED;
    const paymentMethods =
      options?.paymentMethods ?? defaultCentralConfig.CASHFREE_PAYMENT_METHODS;

    if (!clientId || !clientSecret) {
      throw new InternalServerError(
        'GATEWAY_CREDENTIALS_MISSING',
        'Cashfree credentials missing (CASHFREE_CLIENT_ID and CASHFREE_CLIENT_SECRET are required)'
      );
    }

    return {
      clientId,
      clientSecret,
      env,
      apiBaseUrl,
      centralPublicUrl,
      easySplitEnabled,
      paymentMethods,
    };
  }

  async createOrder(
    params: CreateGatewayOrderParams,
    options?: GatewayAdapterOptions
  ): Promise<GatewayOrderResult> {
    const {
      clientId,
      clientSecret,
      apiBaseUrl,
      centralPublicUrl,
      easySplitEnabled,
      paymentMethods,
    } = this.getCredentials(options);

    // Cashfree order_id allows [a-zA-Z0-9_-], max 50 chars
    const safeJobSegment = params.jobId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 24) || 'job';
    const orderId = `cf_${safeJobSegment}_${Date.now().toString(36)}`.slice(0, 50);

    // Cashfree operates in decimal Rupees (e.g. 1500 paise -> 15.00 INR)
    const orderAmountInr = Number((params.amountInPaise / 100).toFixed(2));
    const safeCustomerId =
      `cust_${params.kioskId.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 35)}`;

    // Cashfree order_tags: up to 10 key-value string pairs
    const orderTags: Record<string, string> = {
      kioskId: params.kioskId.trim().slice(0, 255),
      jobId: params.jobId.trim().slice(0, 255),
      platformCommissionPaise: String(params.platformCommissionPaise),
    };
    if (params.subMerchantId) {
      orderTags.subMerchantId = params.subMerchantId.slice(0, 255);
    }
    if (params.notes?.tokenNumber !== undefined) {
      orderTags.tokenNumber = String(params.notes.tokenNumber);
    }

    // Always route return_url through Central NMS's fixed whitelisted domain so ephemeral Quick Tunnels never enter Cashfree order_meta
    const returnUrl = `${centralPublicUrl}/checkout/${orderId}?cf_return=true`;

    const cashfreePayload: Record<string, any> = {
      order_id: orderId,
      order_amount: orderAmountInr,
      order_currency: params.currency || 'INR',
      customer_details: {
        customer_id: safeCustomerId,
        customer_phone: String(params.notes?.customerPhone || '9999999999'),
        customer_name: String(params.notes?.customerName || 'Kiosk Guest'),
        customer_email: String(params.notes?.customerEmail || 'guest@printpulse.local'),
      },
      order_meta: {
        return_url: returnUrl,
        notify_url: `${centralPublicUrl}/api/v1/payments/webhook`,
        ...(paymentMethods ? { payment_methods: paymentMethods } : {}),
      },
      order_tags: orderTags,
    };

    // Attach Easy Split vendor distribution if enabled and vendor ID present
    if (easySplitEnabled && params.subMerchantId) {
      const vendorSharePaise = params.amountInPaise - params.platformCommissionPaise;
      if (vendorSharePaise > 0) {
        cashfreePayload.order_splits = [
          {
            vendor_id: params.subMerchantId,
            amount: Number((vendorSharePaise / 100).toFixed(2)),
            tags: {
              kioskId: params.kioskId.trim(),
              jobId: params.jobId.trim(),
            },
          },
        ];
      }
    }

    const response = await fetch(`${apiBaseUrl}/orders`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-version': this.apiVersion,
        'x-client-id': clientId,
        'x-client-secret': clientSecret,
      },
      body: JSON.stringify(cashfreePayload),
      signal: AbortSignal.timeout(8000),
    });

    if (!response.ok) {
      const errText = await response.text();
      throw new GatewayError(
        `Cashfree rejected order creation (${response.status}): ${errText}`,
        response.status,
        errText
      );
    }

    const data = (await response.json()) as any;
    const returnedOrderId = data.order_id || orderId;
    const paymentSessionId = data.payment_session_id;

    if (!paymentSessionId) {
      throw new GatewayError('Cashfree returned invalid order response (missing payment_session_id)');
    }

    return {
      orderId: returnedOrderId,
      paymentSessionId,
      amountInPaise: params.amountInPaise,
      currency: data.order_currency || params.currency || 'INR',
      checkoutUrl: `${centralPublicUrl}/checkout/${returnedOrderId}`,
      rawResponse: data,
    };
  }

  async executeRefund(
    params: GatewayRefundParams,
    options?: GatewayAdapterOptions
  ): Promise<GatewayRefundResult> {
    const { clientId, clientSecret, apiBaseUrl, easySplitEnabled } = this.getCredentials(options);

    const targetOrderId = params.orderId || params.notes?.orderId;
    if (!targetOrderId) {
      throw new ValidationError('ORDER_ID_REQUIRED', 'Cashfree refund execution requires orderId');
    }

    const refundAmountInr = Number((params.amountInPaise / 100).toFixed(2));
    const refundId = `rfnd_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`.slice(0, 40);

    const refundPayload: Record<string, any> = {
      refund_amount: refundAmountInr,
      refund_id: refundId,
      refund_note: (params.reason || 'Print job interrupted').slice(0, 250),
      refund_speed: 'STANDARD',
    };

    if (easySplitEnabled && params.notes?.subMerchantId) {
      const vendorAmountInr =
        params.notes.vendorSharePaise !== undefined
          ? Number((params.notes.vendorSharePaise / 100).toFixed(2))
          : refundAmountInr;
      if (vendorAmountInr > 0) {
        refundPayload.refund_splits = [
          {
            vendor_id: params.notes.subMerchantId,
            amount: vendorAmountInr,
          },
        ];
      }
    }

    const response = await fetch(`${apiBaseUrl}/orders/${encodeURIComponent(targetOrderId)}/refunds`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-version': this.apiVersion,
        'x-client-id': clientId,
        'x-client-secret': clientSecret,
      },
      body: JSON.stringify(refundPayload),
      signal: AbortSignal.timeout(8000),
    });

    if (!response.ok) {
      const errText = await response.text().catch(() => 'Unknown error');
      throw new GatewayError(
        `Cashfree refund API error (${response.status}): ${errText}`,
        response.status,
        errText
      );
    }

    const data = (await response.json()) as any;
    const rawStatus = String(data.refund_status || '').toUpperCase();
    let status: 'processed' | 'pending' | 'failed' = 'processed';
    if (rawStatus === 'PENDING') {
      status = 'pending';
    } else if (rawStatus === 'CANCELLED' || rawStatus === 'ONHOLD') {
      status = 'failed';
    }

    return {
      refundId: String(data.cf_refund_id || data.refund_id || refundId),
      status,
      rawResponse: data,
    };
  }

  /**
   * Verifies Cashfree's Base64 HMAC-SHA256 signature over (x-webhook-timestamp + rawBody).
   */
  verifyWebhookSignature(
    rawBuffer: Buffer,
    headers: Record<string, string | string[] | undefined>,
    secret: string
  ): boolean {
    const rawSig = headers['x-webhook-signature'];
    const rawTs = headers['x-webhook-timestamp'];

    const signatureHeader = (Array.isArray(rawSig) ? rawSig[0] : rawSig)?.trim();
    const timestampHeader = (Array.isArray(rawTs) ? rawTs[0] : rawTs)?.trim();

    if (!signatureHeader || !timestampHeader || !secret) {
      return false;
    }

    try {
      const signedPayload = `${timestampHeader}${rawBuffer.toString('utf8')}`;
      const computedBase64 = crypto
        .createHmac('sha256', secret)
        .update(signedPayload)
        .digest('base64');

      const sigBuf = Buffer.from(signatureHeader, 'base64');
      const compBuf = Buffer.from(computedBase64, 'base64');

      if (sigBuf.length === 0 || sigBuf.length !== compBuf.length) {
        return false;
      }

      return crypto.timingSafeEqual(sigBuf, compBuf);
    } catch {
      return false;
    }
  }

  parseWebhook(
    rawBuffer: Buffer,
    headers: Record<string, string | string[] | undefined> = {}
  ): ParsedWebhookEvent {
    const payload = JSON.parse(rawBuffer.toString('utf8'));
    const event = typeof payload.type === 'string' ? payload.type : '';

    const dataObj = payload.data || {};
    const orderObj = dataObj.order || {};
    const paymentObj = dataObj.payment || {};
    const refundObj = dataObj.refund || {};
    const orderTags = orderObj.order_tags || {};

    const webhookIdHeader = headers['x-webhook-id'] || headers['x-gateway-event-id'];
    const rawEventId =
      (Array.isArray(webhookIdHeader) ? webhookIdHeader[0] : webhookIdHeader) ||
      refundObj.cf_refund_id ||
      paymentObj.cf_payment_id ||
      orderObj.order_id;

    const eventId = rawEventId !== undefined && rawEventId !== null ? String(rawEventId).trim() : '';

    const orderId = orderObj.order_id || refundObj.order_id;
    const rawPaymentId = paymentObj.cf_payment_id || refundObj.cf_payment_id;
    const paymentId = rawPaymentId !== undefined && rawPaymentId !== null ? String(rawPaymentId) : undefined;

    const rawAmountInr =
      paymentObj.payment_amount ?? orderObj.order_amount ?? refundObj.refund_amount;
    const amount =
      typeof rawAmountInr === 'number' && !isNaN(rawAmountInr)
        ? Math.round(rawAmountInr * 100)
        : undefined;

    const kioskId = orderTags.kioskId || payload.kioskId;
    const jobId = orderTags.jobId || payload.jobId;
    const method = paymentObj.payment_group || null;

    // Parse millisecond timestamp header or ISO event_time
    let timestamp: number | undefined;
    const rawTsHeader = headers['x-webhook-timestamp'];
    const tsHeaderVal = Array.isArray(rawTsHeader) ? rawTsHeader[0] : rawTsHeader;

    if (tsHeaderVal && !isNaN(Number(tsHeaderVal))) {
      timestamp = Number(tsHeaderVal);
    } else if (payload.event_time) {
      const parsedMs = Date.parse(payload.event_time);
      if (!isNaN(parsedMs)) {
        timestamp = Math.floor(parsedMs / 1000);
      }
    }

    const rawStatus = String(
      paymentObj.payment_status || refundObj.refund_status || ''
    ).toUpperCase();

    let status: 'captured' | 'failed' | 'refunded' | 'unknown' = 'unknown';

    if (event.includes('REFUND') || refundObj.cf_refund_id) {
      status = 'refunded';
    } else if (
      event === 'PAYMENT_FAILED_WEBHOOK' ||
      event === 'PAYMENT_USER_DROPPED_WEBHOOK' ||
      rawStatus === 'FAILED' ||
      rawStatus === 'USER_DROPPED'
    ) {
      status = 'failed';
    } else if (event === 'PAYMENT_SUCCESS_WEBHOOK' || rawStatus === 'SUCCESS') {
      status = 'captured';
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
      fee: null,
      status,
      rawStatus,
      timestamp,
      rawPayload: payload,
    };
  }

  /**
   * Authoritatively queries Cashfree Order + Payments APIs to reconcile order state
   * when webhooks are delayed or when the user returns to /checkout/:orderId?cf_return=true.
   */
  async fetchOrderStatus(
    orderId: string,
    options?: GatewayAdapterOptions
  ): Promise<GatewayOrderStatusResult> {
    const { clientId, clientSecret, apiBaseUrl } = this.getCredentials(options);
    const headers = {
      'Content-Type': 'application/json',
      'x-api-version': this.apiVersion,
      'x-client-id': clientId,
      'x-client-secret': clientSecret,
    };

    const orderRes = await fetch(`${apiBaseUrl}/orders/${encodeURIComponent(orderId)}`, {
      method: 'GET',
      headers,
      signal: AbortSignal.timeout(5000),
    });

    if (!orderRes.ok) {
      const errText = await orderRes.text().catch(() => 'Unknown error');
      throw new GatewayError(
        `Cashfree order status query failed (${orderRes.status}): ${errText}`,
        orderRes.status,
        errText
      );
    }

    const orderData = (await orderRes.json()) as any;
    const rawOrderStatus = String(orderData.order_status || 'UNKNOWN').toUpperCase();
    const mappedOrderStatus: GatewayOrderStatusResult['orderStatus'] =
      rawOrderStatus === 'PAID' ||
      rawOrderStatus === 'ACTIVE' ||
      rawOrderStatus === 'EXPIRED' ||
      rawOrderStatus === 'TERMINATED' ||
      rawOrderStatus === 'FAILED'
        ? (rawOrderStatus as GatewayOrderStatusResult['orderStatus'])
        : 'UNKNOWN';

    let paymentId: string | undefined;
    let amountInPaise: number | undefined;
    let method: string | null = null;
    let latestPaymentStatus: string | undefined = 'NOT_ATTEMPTED';
    let failureReason: string | undefined;
    let paymentsData: any[] = [];

    try {
      const paymentsRes = await fetch(`${apiBaseUrl}/orders/${encodeURIComponent(orderId)}/payments`, {
        method: 'GET',
        headers,
        signal: AbortSignal.timeout(5000),
      });
      if (paymentsRes.ok) {
        const parsed = (await paymentsRes.json()) as any;
        if (Array.isArray(parsed)) {
          paymentsData = parsed;
        }
      }
    } catch {
      // Non-fatal; order_status from /orders/:id still resolves state
    }

    if (paymentsData.length > 0) {
      const capturedAttempt =
        paymentsData.find(
          (p) => String(p?.payment_status || '').toUpperCase() === 'SUCCESS' || p?.is_captured === true
        ) || paymentsData[0];

      if (capturedAttempt) {
        if (capturedAttempt.cf_payment_id !== undefined && capturedAttempt.cf_payment_id !== null) {
          paymentId = String(capturedAttempt.cf_payment_id);
        }
        const rawAmt = capturedAttempt.payment_amount ?? orderData.order_amount;
        if (typeof rawAmt === 'number' && !isNaN(rawAmt)) {
          amountInPaise = Math.round(rawAmt * 100);
        }
        method = capturedAttempt.payment_group || null;
        latestPaymentStatus = String(capturedAttempt.payment_status || 'UNKNOWN').toUpperCase();
        failureReason =
          capturedAttempt.error_details?.error_description ||
          capturedAttempt.payment_message ||
          undefined;
      }
    } else if (typeof orderData.order_amount === 'number' && !isNaN(orderData.order_amount)) {
      amountInPaise = Math.round(orderData.order_amount * 100);
    }

    return {
      orderId: orderData.order_id || orderId,
      orderStatus: mappedOrderStatus,
      paymentId,
      amountInPaise,
      method,
      latestPaymentStatus,
      failureReason,
      rawResponse: { order: orderData, payments: paymentsData },
    };
  }
}
