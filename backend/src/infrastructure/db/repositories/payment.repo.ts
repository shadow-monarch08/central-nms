import { DatabaseClient } from '../client';
import { PaymentRecord } from '../../../app/types/payment.types';
import { OrderRepository } from './order.repo';

export class PaymentRepository {
  static async create(
    db: DatabaseClient,
    payment: {
      paymentId: string;
      orderId: string;
      deviceId: string;
      amountPaise: number;
      status: 'captured' | 'failed' | 'refunded';
      method?: string;
      gatewayFeePaise?: number;
      rawPayload?: any;
    }
  ): Promise<PaymentRecord> {
    const trimmedDeviceId = payment.deviceId.trim();
    await OrderRepository.ensureOrderExists(db, payment.orderId, trimmedDeviceId, payment.amountPaise);

    const now = new Date().toISOString();
    const query = `
      INSERT INTO payments (
        payment_id, order_id, device_id, amount_paise, status,
        method, gateway_fee_paise, raw_payload_json, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(payment_id) DO UPDATE SET
        status = excluded.status,
        method = COALESCE(excluded.method, payments.method),
        gateway_fee_paise = COALESCE(excluded.gateway_fee_paise, payments.gateway_fee_paise),
        raw_payload_json = COALESCE(excluded.raw_payload_json, payments.raw_payload_json),
        updated_at = excluded.updated_at
      RETURNING *
    `;

    const rawJson = payment.rawPayload ? JSON.stringify(payment.rawPayload) : null;

    const result = await db
      .prepare(query)
      .bind(
        payment.paymentId,
        payment.orderId,
        trimmedDeviceId,
        payment.amountPaise,
        payment.status,
        payment.method || null,
        payment.gatewayFeePaise || null,
        rawJson,
        now,
        now
      )
      .first<PaymentRecord>();

    if (!result) {
      const fallback = await db
        .prepare('SELECT * FROM payments WHERE payment_id = ?')
        .bind(payment.paymentId)
        .first<PaymentRecord>();
      if (!fallback) {
        throw new Error(`Failed to insert and retrieve payment record ${payment.paymentId}`);
      }
      return fallback;
    }

    return result;
  }

  static async findById(db: DatabaseClient, paymentId: string): Promise<PaymentRecord | null> {
    return await db
      .prepare('SELECT * FROM payments WHERE payment_id = ?')
      .bind(paymentId)
      .first<PaymentRecord>();
  }

  static async findByOrderId(db: DatabaseClient, orderId: string): Promise<PaymentRecord | null> {
    return await db
      .prepare('SELECT * FROM payments WHERE order_id = ?')
      .bind(orderId)
      .first<PaymentRecord>();
  }

  static async updateStatus(
    db: DatabaseClient,
    paymentId: string,
    status: 'captured' | 'failed' | 'refunded'
  ): Promise<void> {
    const now = new Date().toISOString();
    await db
      .prepare('UPDATE payments SET status = ?, updated_at = ? WHERE payment_id = ?')
      .bind(status, now, paymentId)
      .run();
  }
}
