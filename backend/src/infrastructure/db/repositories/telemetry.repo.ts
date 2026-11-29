import { DatabaseClient } from '../client';
import { TelemetryPayload, TelemetryRecord } from '../../../app/types/telemetry.types';

export class TelemetryRepository {
  static async insert(db: DatabaseClient, data: TelemetryPayload): Promise<void> {
    const createdAt = new Date().toISOString();
    const query = `
      INSERT INTO telemetry_snapshots (
        device_id, cpu_percent, memory_percent, disk_percent,
        uptime_seconds, local_ip, wifi_ssid, wifi_signal_dbm,
        tunnel_url, printers_json, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `;

    await db.prepare(query)
      .bind(
        data.nodeId,
        data.vitals.cpuPercent,
        data.vitals.memoryPercent,
        data.vitals.diskPercent,
        data.vitals.uptimeSeconds,
        data.network.localIp,
        data.network.wifiSsid || null,
        data.network.wifiSignalDbm ?? null,
        data.network.tunnelUrl || null,
        JSON.stringify(data.printers || []),
        createdAt
      )
      .run();
  }

  static async findLatestByDeviceId(
    db: DatabaseClient,
    deviceId: string
  ): Promise<TelemetryRecord | null> {
    return await db.prepare(`
      SELECT * FROM telemetry_snapshots 
      WHERE device_id = ? 
      ORDER BY created_at DESC 
      LIMIT 1
    `).bind(deviceId).first<TelemetryRecord>();
  }
}
