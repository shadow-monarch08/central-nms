import { DatabaseClient } from '../client';
import { PlatformOrderRecord } from '../../../app/types/payment.types';
import { DeviceRepository } from './device.repo';

export class OrderRepository {
  static async create(
    db: DatabaseClient,
    order: {
      orderId: string;
      deviceId: string;
      jobId: string;
      amountPaise: number;
      commissionPaise: number;
      currency?: string;
      checkoutUrl?: string;
      notes?: Record<string, any>;
    }
  ): Promise<PlatformOrderRecord> {
    const trimmedDeviceId = order.deviceId.trim();
    await DeviceRepository.ensureDeviceExists(db, trimmedDeviceId);

    const now = new Date().toISOString();
    const query = `
      INSERT INTO platform_orders (
        order_id, device_id, job_id, amount_paise, commission_paise,
        currency, status, checkout_url, notes_json, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, 'created', ?, ?, ?, ?)
      ON CONFLICT(order_id) DO UPDATE SET
        device_id = excluded.device_id,
        job_id = excluded.job_id,
        amount_paise = excluded.amount_paise,
        commission_paise = excluded.commission_paise,
        checkout_url = COALESCE(excluded.checkout_url, platform_orders.checkout_url),
        notes_json = COALESCE(excluded.notes_json, platform_orders.notes_json),
        updated_at = excluded.updated_at
      RETURNING *
    `;

    const notesJson = order.notes ? JSON.stringify(order.notes) : null;
    const currency = order.currency || 'INR';

    const result = await db
      .prepare(query)
      .bind(
        order.orderId,
        trimmedDeviceId,
        order.jobId,
        order.amountPaise,
        order.commissionPaise,
        currency,
        order.checkoutUrl || null,
        notesJson,
        now,
        now
      )
      .first<PlatformOrderRecord>();

    if (!result) {
      // Fallback query if RETURNING * is not supported in some sqlite builds
      const fallback = await db
        .prepare('SELECT * FROM platform_orders WHERE order_id = ?')
        .bind(order.orderId)
        .first<PlatformOrderRecord>();
      if (!fallback) {
        throw new Error(`Failed to insert and retrieve platform_order ${order.orderId}`);
      }
      return fallback;
    }

    return result;
  }

  static async ensureOrderExists(
    db: DatabaseClient,
    orderId: string,
    deviceId: string,
    amountPaise: number = 0,
    jobId: string = 'unknown_job'
  ): Promise<PlatformOrderRecord> {
    const trimmedDeviceId = deviceId.trim();
    await DeviceRepository.ensureDeviceExists(db, trimmedDeviceId);

    const existing = await this.findById(db, orderId);
    if (existing) {
      return existing;
    }

    const now = new Date().toISOString();
    await db
      .prepare(
        `INSERT OR IGNORE INTO platform_orders (
          order_id, device_id, job_id, amount_paise, commission_paise,
          currency, status, created_at, updated_at
        ) VALUES (?, ?, ?, ?, 0, 'INR', 'created', ?, ?)`
      )
      .bind(orderId, trimmedDeviceId, jobId, amountPaise, now, now)
      .run();

    const created = await this.findById(db, orderId);
    return created!;
  }

  static async findById(db: DatabaseClient, orderId: string): Promise<PlatformOrderRecord | null> {
    return await db
      .prepare('SELECT * FROM platform_orders WHERE order_id = ?')
      .bind(orderId)
      .first<PlatformOrderRecord>();
  }

  static async findByJobId(db: DatabaseClient, jobId: string): Promise<PlatformOrderRecord | null> {
    return await db
      .prepare('SELECT * FROM platform_orders WHERE job_id = ?')
      .bind(jobId)
      .first<PlatformOrderRecord>();
  }

  static async updateStatus(
    db: DatabaseClient,
    orderId: string,
    status: 'created' | 'paid' | 'refunded' | 'cancelled'
  ): Promise<void> {
    const now = new Date().toISOString();
    await db
      .prepare('UPDATE platform_orders SET status = ?, updated_at = ? WHERE order_id = ?')
      .bind(status, now, orderId)
      .run();
  }
}
