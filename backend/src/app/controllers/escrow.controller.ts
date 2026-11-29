import { Context } from 'hono';
import { Bindings } from '../../config/env';
import { centralEscrowService } from '../services/centralEscrow.service';
import { EscrowScheduleRequest, EscrowCancelRequest } from '../types/payment.types';

export class EscrowController {
  static async schedule(c: Context<{ Bindings: Bindings }>) {
    let body: Partial<EscrowScheduleRequest>;
    try {
      body = await c.req.json<EscrowScheduleRequest>();
    } catch {
      return c.json({ error: 'Malformed JSON payload' }, 400);
    }

    const { orderId, paymentId, amountInPaise, delayMs, reason } = body || {};

    if (!orderId || typeof orderId !== 'string' || orderId.trim() === '') {
      return c.json({ error: 'orderId is required' }, 400);
    }

    if (!paymentId || typeof paymentId !== 'string' || paymentId.trim() === '') {
      return c.json({ error: 'paymentId is required' }, 400);
    }

    if (
      amountInPaise === undefined ||
      amountInPaise === null ||
      typeof amountInPaise !== 'number' ||
      !Number.isInteger(amountInPaise) ||
      amountInPaise <= 0
    ) {
      return c.json({ error: 'amountInPaise must be a positive integer in paise' }, 400);
    }

    if (
      delayMs !== undefined &&
      delayMs !== null &&
      (typeof delayMs !== 'number' || !Number.isInteger(delayMs) || delayMs <= 0)
    ) {
      return c.json({ error: 'delayMs must be a positive integer if provided' }, 400);
    }

    const gatewayUrl = (c.env?.MOCK_GATEWAY_URL as string) || undefined;
    const gatewayName = (c.env?.PAYMENT_GATEWAY as string) || undefined;

    const record = centralEscrowService.scheduleRefund({
      orderId,
      paymentId,
      amountInPaise,
      delayMs,
      reason,
      gatewayUrl,
      gatewayName,
    });

    return c.json({ status: 'scheduled', record }, 201);
  }

  static async cancel(c: Context<{ Bindings: Bindings }>) {
    let body: Partial<EscrowCancelRequest>;
    try {
      body = await c.req.json<EscrowCancelRequest>();
    } catch {
      return c.json({ error: 'Malformed JSON payload' }, 400);
    }

    const { orderId, reason } = body || {};

    if (!orderId || typeof orderId !== 'string') {
      return c.json({ error: 'orderId is required' }, 400);
    }

    const record = centralEscrowService.cancelRefund(orderId, reason || 'SHOPKEEPER_OVERRIDE');
    if (!record) {
      return c.json({ error: 'Escrow record not found' }, 404);
    }

    return c.json({ status: 'cancelled', record }, 200);
  }

  static async refundNow(c: Context<{ Bindings: Bindings }>) {
    let body: { orderId?: string };
    try {
      body = await c.req.json<{ orderId?: string }>();
    } catch {
      return c.json({ error: 'Malformed JSON payload' }, 400);
    }

    const { orderId } = body || {};

    if (!orderId || typeof orderId !== 'string') {
      return c.json({ error: 'orderId is required' }, 400);
    }

    const gatewayUrl = (c.env?.MOCK_GATEWAY_URL as string) || undefined;
    const gatewayName = (c.env?.PAYMENT_GATEWAY as string) || undefined;
    const record = await centralEscrowService.triggerRefundNow(orderId, gatewayUrl, gatewayName);

    if (!record) {
      return c.json({ error: 'Escrow record not found' }, 404);
    }

    return c.json({ status: record.status, record }, 200);
  }

  static async getStatus(c: Context<{ Bindings: Bindings }>) {
    const orderId = c.req.param('orderId');
    if (!orderId) {
      return c.json({ error: 'orderId is required' }, 400);
    }

    const record = centralEscrowService.getEscrowStatus(orderId);
    if (!record) {
      return c.json({ error: 'Escrow record not found' }, 404);
    }

    return c.json(record, 200);
  }

  static async listPending(c: Context<{ Bindings: Bindings }>) {
    const pending = centralEscrowService.listPending();
    return c.json({ count: pending.length, escrow: pending }, 200);
  }
}
