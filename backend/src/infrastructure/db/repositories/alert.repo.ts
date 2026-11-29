import { DatabaseClient } from '../client';
import { AlertPayload, AlertRecord } from '../../../app/types/alert.types';

export class AlertRepository {
  static async insert(db: DatabaseClient, data: AlertPayload): Promise<void> {
    const createdAt = data.timestamp || new Date().toISOString();
    const query = `
      INSERT OR IGNORE INTO alerts (
        alert_id, device_id, code, severity, message, metadata_json, status, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, 'ACTIVE', ?)
    `;

    await db.prepare(query)
      .bind(
        data.alertId,
        data.nodeId,
        data.code,
        data.severity,
        data.message,
        data.metadata ? JSON.stringify(data.metadata) : null,
        createdAt
      )
      .run();
  }

  static async findActiveAlerts(db: DatabaseClient): Promise<AlertRecord[]> {
    const { results } = await db.prepare(`
      SELECT * FROM alerts 
      WHERE status = 'ACTIVE' 
      ORDER BY created_at DESC
    `).all<AlertRecord>();
    return results || [];
  }

  static async countActive(db: DatabaseClient): Promise<number> {
    const row = await db.prepare(`
      SELECT COUNT(*) as count FROM alerts WHERE status = 'ACTIVE'
    `).first<{ count: number }>();
    return row?.count || 0;
  }
}
