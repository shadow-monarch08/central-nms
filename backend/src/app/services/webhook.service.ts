import { DatabaseClient } from '../../infrastructure/db/client';
import { PaymentRepository } from '../../infrastructure/db/repositories/payment.repo';
import { OrderRepository } from '../../infrastructure/db/repositories/order.repo';
import { defaultCentralConfig } from '../../config/env';
import { hmacValidator } from './hmacValidator.service';
import { idempotencyService } from '../../infrastructure/cache/idempotency.service';
import { kioskHubService } from '../../infrastructure/realtime/kioskHub.service';
import { KioskWebSocketMessage } from '../types/payment.types';
import { GatewayFactory } from '../../factories/gateway.factory';

export interface WebhookHeaders {
  [key: string]: string | string[] | undefined;
}

export interface WebhookProcessResult {
  statusCode: number;
  body: Record<string, any>;
}

export class WebhookService {
  /**
   * High-security webhook ingress orchestration pipeline.
   * Supports both internal Mock Gateway and real Razorpay webhooks seamlessly.
   */
  static async processWebhook(
    db: DatabaseClient | undefined,
    rawBuffer: Buffer,
    headers: WebhookHeaders,
    options: {
      secret?: string;
      toleranceSeconds?: number;
      gatewayName?: string;
    } = {}
  ): Promise<WebhookProcessResult> {
    const adapter = GatewayFactory.getAdapter(options.gatewayName);
    const defaultSecret =
      adapter.name === 'cashfree'
        ? defaultCentralConfig.CASHFREE_CLIENT_SECRET || defaultCentralConfig.WEBHOOK_SECRET
        : adapter.name === 'razorpay'
        ? defaultCentralConfig.RAZORPAY_WEBHOOK_SECRET || defaultCentralConfig.WEBHOOK_SECRET
        : defaultCentralConfig.WEBHOOK_SECRET;
    const secret = options.secret || defaultSecret;
    const tolerance = options.toleranceSeconds ?? defaultCentralConfig.TIMESTAMP_SKEW_TOLERANCE_SECONDS;

    // 1. Validate raw buffer presence
    if (!rawBuffer || rawBuffer.length === 0) {
      return {
        statusCode: 400,
        body: { error: 'Empty webhook payload' },
      };
    }

    // 2. Extract signature header
    const sigHeader =
      headers['x-gateway-signature'] ||
      headers['x-razorpay-signature'] ||
      headers['x-webhook-signature'] ||
      headers['x-signature'];
    const signature = (Array.isArray(sigHeader) ? sigHeader[0] : sigHeader) as string | undefined;

    if (!signature) {
      return {
        statusCode: 401,
        body: { error: 'Missing webhook signature header' },
      };
    }

    // 3. Constant-time raw-buffer HMAC verification via Adapter
    const isValidSignature = adapter.verifyWebhookSignature(rawBuffer, headers, secret);
    if (!isValidSignature) {
      return {
        statusCode: 401,
        body: { error: 'Invalid webhook signature' },
      };
    }

    // 4. Parse JSON payload via Adapter
    let parsed;
    try {
      parsed = adapter.parseWebhook(rawBuffer, headers);
    } catch {
      return {
        statusCode: 400,
        body: { error: 'Malformed JSON payload' },
      };
    }

    // 5. Strict Timestamp Verification (Pillar 2 Skew Restriction)
    const headerTs =
      headers['x-gateway-timestamp'] ||
      headers['x-webhook-timestamp'] ||
      headers['x-timestamp'];
    const headerTimestamp = (Array.isArray(headerTs) ? headerTs[0] : headerTs) as string | undefined;
    const payloadTimestamp = parsed.timestamp;

    if (headerTimestamp === undefined && payloadTimestamp === undefined) {
      return {
        statusCode: 400,
        body: {
          error: 'Missing webhook timestamp (X-Gateway-Timestamp or payload timestamp required)',
        },
      };
    }

    // Check signed payload timestamp if present
    if (payloadTimestamp !== undefined) {
      const payloadCheck = hmacValidator.verifyTimestamp(payloadTimestamp, tolerance);
      if (!payloadCheck.valid) {
        return {
          statusCode: 400,
          body: { error: payloadCheck.error },
        };
      }
    }

    // Check HTTP header timestamp if present
    if (headerTimestamp !== undefined) {
      const headerCheck = hmacValidator.verifyTimestamp(headerTimestamp, tolerance);
      if (!headerCheck.valid) {
        return {
          statusCode: 400,
          body: { error: headerCheck.error },
        };
      }
    }

    // 6. Mandatory Atomic Idempotency Check (Pillar 2 Replay Defense)
    const eventId = parsed.eventId;
    if (!eventId) {
      return {
        statusCode: 400,
        body: {
          error: 'Missing or empty eventId/paymentId in webhook payload for idempotency deduplication',
        },
      };
    }

    const isUnique = await idempotencyService.checkAndSet(eventId);
    if (!isUnique) {
      return {
        statusCode: 200,
        body: {
          status: 'duplicate_event_acknowledged',
          message: 'Event already processed',
          duplicate: true,
          eventId,
        },
      };
    }

    // 7. Strict message type mapping (Only genuine captures authorize printing)
    let messageType: 'PAYMENT_AUTHORIZED' | 'PAYMENT_FAILED' | null = null;

    if (parsed.status === 'captured') {
      messageType = 'PAYMENT_AUTHORIZED';
    } else if (parsed.status === 'failed') {
      messageType = 'PAYMENT_FAILED';
    } else {
      // 'refunded' or 'unknown' must NEVER authorize printing
      messageType = null;
    }

    // 8. Persist payment & order status in database if available
    const { kioskId, jobId, orderId, paymentId, amount, method, fee, rawPayload } = parsed;

    if (db && paymentId && orderId && kioskId) {
      try {
        const paymentStatus: 'captured' | 'failed' | 'refunded' =
          messageType === 'PAYMENT_AUTHORIZED'
            ? 'captured'
            : messageType === 'PAYMENT_FAILED'
            ? 'failed'
            : parsed.status === 'refunded'
            ? 'refunded'
            : (parsed.rawStatus as any) || 'captured';

        await PaymentRepository.create(db, {
          paymentId,
          orderId,
          deviceId: kioskId,
          amountPaise: amount || 0,
          status: paymentStatus,
          method: method ?? undefined,
          gatewayFeePaise: fee ?? undefined,
          rawPayload,
        });

        if (messageType === 'PAYMENT_AUTHORIZED') {
          await OrderRepository.updateStatus(db, orderId, 'paid');
        } else if (parsed.status === 'refunded') {
          await OrderRepository.updateStatus(db, orderId, 'refunded');
        }
      } catch (err) {
        console.warn('[WebhookService] DB persistence warning (non-fatal):', err);
      }
    }

    // 9. Dispatch down Kiosk WebSocket Stream
    let dispatchResult = { delivered: false, queued: false, kioskId: kioskId || '' };

    if (messageType && kioskId) {
      const wsMessage: KioskWebSocketMessage = {
        type: messageType,
        jobId,
        orderId,
        amount,
        paymentId,
        timestamp: Math.floor(Date.now() / 1000),
      };

      dispatchResult = kioskHubService.dispatchToKiosk(kioskId, wsMessage);
    }

    return {
      statusCode: 200,
      body: {
        status: 'ok',
        eventId,
        processed: true,
        messageType: messageType || 'unhandled_event',
        dispatched: dispatchResult.delivered,
        queued: dispatchResult.queued,
      },
    };
  }
}
