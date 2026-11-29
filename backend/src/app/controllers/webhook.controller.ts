import { Context } from 'hono';
import { Bindings } from '../../config/env';
import { WebhookService } from '../services/webhook.service';

export class WebhookController {
  static async handleWebhook(c: Context<{ Bindings: Bindings }>) {
    let rawBuffer: Buffer;
    try {
      const arrayBuf = await c.req.raw.arrayBuffer();
      rawBuffer = Buffer.from(arrayBuf);
    } catch {
      return c.json({ error: 'Failed to read request payload' }, 400);
    }

    if (!rawBuffer || rawBuffer.length === 0) {
      return c.json({ error: 'Empty webhook payload' }, 400);
    }

    // Extract all headers case-insensitively
    const headers: Record<string, string> = {};
    c.req.raw.headers.forEach((val, key) => {
      headers[key.toLowerCase()] = val;
    });

    const gatewayName = (c.env?.PAYMENT_GATEWAY as string) || undefined;
    const isCashfree = gatewayName?.toLowerCase() === 'cashfree';
    const isRazorpay = gatewayName?.toLowerCase() === 'razorpay';
    const secret = isCashfree
      ? (c.env?.CASHFREE_CLIENT_SECRET as string) || (c.env?.WEBHOOK_SECRET as string) || undefined
      : isRazorpay
      ? (c.env?.RAZORPAY_WEBHOOK_SECRET as string) || (c.env?.WEBHOOK_SECRET as string) || undefined
      : (c.env?.WEBHOOK_SECRET as string) || undefined;
    const toleranceRaw = c.env?.TIMESTAMP_SKEW_TOLERANCE_SECONDS;
    const toleranceSeconds =
      toleranceRaw !== undefined && !isNaN(Number(toleranceRaw))
        ? Number(toleranceRaw)
        : undefined;

    const result = await WebhookService.processWebhook(
      c.env?.DB,
      rawBuffer,
      headers,
      {
        secret,
        toleranceSeconds,
        gatewayName,
      }
    );

    return c.json(result.body, result.statusCode as any);
  }
}
