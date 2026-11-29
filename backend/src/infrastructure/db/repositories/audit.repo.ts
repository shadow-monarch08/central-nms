import { DatabaseClient } from '../client';
import { AuditPayload, AuditRecord } from '../../../app/types/audit.types';

export class AuditRepository {
  static async upsert(
    db: DatabaseClient,
    data: AuditPayload,
    isVerified: boolean
  ): Promise<void> {
    const createdAt = new Date().toISOString();
    const query = `
      INSERT INTO daily_audits (
        device_id, audit_date, total_jobs, completed_jobs, failed_jobs,
        total_pages, color_pages, bw_pages, total_revenue, incidents_json,
        signature, is_verified, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(device_id, audit_date) DO UPDATE SET
        total_jobs = excluded.total_jobs,
        completed_jobs = excluded.completed_jobs,
        failed_jobs = excluded.failed_jobs,
        total_pages = excluded.total_pages,
        color_pages = excluded.color_pages,
        bw_pages = excluded.bw_pages,
        total_revenue = excluded.total_revenue,
        incidents_json = excluded.incidents_json,
        signature = excluded.signature,
        is_verified = excluded.is_verified,
        created_at = excluded.created_at
    `;

    await db.prepare(query)
      .bind(
        data.nodeId,
        data.auditDate,
        data.summary.totalJobs,
        data.summary.completedJobs,
        data.summary.failedJobs,
        data.summary.totalPages,
        data.summary.colorPages,
        data.summary.bwPages,
        data.summary.totalRevenue,
        data.incidentsRollup ? JSON.stringify(data.incidentsRollup) : null,
        data.signature,
        isVerified ? 1 : 0,
        createdAt
      )
      .run();
  }

  static async findByDate(db: DatabaseClient, date: string): Promise<AuditRecord[]> {
    const { results } = await db.prepare(`
      SELECT * FROM daily_audits WHERE audit_date = ?
    `).bind(date).all<AuditRecord>();
    return results || [];
  }

  static async getFleetDailyTotals(
    db: DatabaseClient,
    date: string
  ): Promise<{ totalPages: number; totalRevenue: number }> {
    const row = await db.prepare(`
      SELECT 
        COALESCE(SUM(total_pages), 0) as totalPages,
        COALESCE(SUM(total_revenue), 0) as totalRevenue
      FROM daily_audits 
      WHERE audit_date = ?
    `).bind(date).first<{ totalPages: number; totalRevenue: number }>();

    return {
      totalPages: row?.totalPages || 0,
      totalRevenue: row?.totalRevenue || 0
    };
  }
}
