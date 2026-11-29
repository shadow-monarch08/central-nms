import { DatabaseClient } from '../client';
import { DeviceRecord, DeviceRegistrationRequest } from '../../../app/types/device.types';

export class DeviceRepository {
  static async create(
    db: DatabaseClient,
    deviceId: string,
    deviceSecret: string,
    data: DeviceRegistrationRequest,
    hardwareId: string
  ): Promise<DeviceRecord> {
    const registeredAt = new Date().toISOString();
    const query = `
      INSERT INTO devices (
        device_id, device_secret, shop_name, owner_phone, location,
        local_ip, mac_address, hardware_id, tunnel_url, app_version,
        claim_status, allow_re_register, registered_at, status
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'CLAIMED', 0, ?, 'offline')
      RETURNING *
    `;

    const result = await db.prepare(query)
      .bind(
        deviceId,
        deviceSecret,
        data.shopName,
        data.ownerPhone || null,
        data.location || null,
        data.localIp || null,
        data.macAddress || null,
        hardwareId,
        data.tunnelUrl || null,
        data.appVersion || null,
        registeredAt
      )
      .first<DeviceRecord>();

    if (!result) {
      throw new Error('Failed to insert and retrieve device record');
    }

    return result;
  }

  static async findById(db: DatabaseClient, deviceId: string): Promise<DeviceRecord | null> {
    return await db.prepare('SELECT * FROM devices WHERE device_id = ?')
      .bind(deviceId)
      .first<DeviceRecord>();
  }

  static async ensureDeviceExists(db: DatabaseClient, deviceId: string): Promise<DeviceRecord> {
    const trimmed = deviceId.trim();
    const existing = await this.findById(db, trimmed);
    if (existing) {
      return existing;
    }
    const registeredAt = new Date().toISOString();
    await db
      .prepare(
        `INSERT OR IGNORE INTO devices (
          device_id, device_secret, shop_name, claim_status, registered_at, status
        ) VALUES (?, ?, ?, 'CLAIMED', ?, 'online')`
      )
      .bind(trimmed, `sec_auto_${trimmed}`, `Kiosk ${trimmed}`, registeredAt)
      .run();

    const created = await this.findById(db, trimmed);
    return created!;
  }

  static async findByHardwareId(db: DatabaseClient, hardwareId: string): Promise<DeviceRecord | null> {
    return await db.prepare('SELECT * FROM devices WHERE hardware_id = ? OR mac_address = ?')
      .bind(hardwareId, hardwareId)
      .first<DeviceRecord>();
  }

  static async findSecret(db: DatabaseClient, deviceId: string): Promise<string | null> {
    const row = await db.prepare('SELECT device_secret FROM devices WHERE device_id = ?')
      .bind(deviceId)
      .first<{ device_secret: string }>();
    return row?.device_secret || null;
  }

  static async findAll(db: DatabaseClient): Promise<DeviceRecord[]> {
    const { results } = await db.prepare(`
      SELECT * FROM devices ORDER BY registered_at DESC
    `).all<DeviceRecord>();
    return results || [];
  }

  static async reCommission(
    db: DatabaseClient,
    deviceId: string,
    newSecret: string,
    data: DeviceRegistrationRequest
  ): Promise<DeviceRecord> {
    const now = new Date().toISOString();
    const query = `
      UPDATE devices 
      SET device_secret = ?,
          shop_name = ?,
          tunnel_url = COALESCE(?, tunnel_url),
          local_ip = COALESCE(?, local_ip),
          app_version = COALESCE(?, app_version),
          allow_re_register = 0,
          claim_status = 'CLAIMED',
          re_registered_at = ?
      WHERE device_id = ?
      RETURNING *
    `;

    const result = await db.prepare(query)
      .bind(
        newSecret,
        data.shopName,
        data.tunnelUrl || null,
        data.localIp || null,
        data.appVersion || null,
        now,
        deviceId
      )
      .first<DeviceRecord>();

    if (!result) {
      throw new Error(`Failed to re-commission device ${deviceId}`);
    }

    return result;
  }

  static async setAllowReRegister(
    db: DatabaseClient,
    deviceId: string,
    allow: boolean
  ): Promise<boolean> {
    const flag = allow ? 1 : 0;
    const res = await db.prepare('UPDATE devices SET allow_re_register = ? WHERE device_id = ?')
      .bind(flag, deviceId)
      .run();
    return (res.meta?.changes ?? 1) > 0;
  }

  static async updateLastSeen(
    db: DatabaseClient,
    deviceId: string,
    status: 'online' | 'warning' | 'offline',
    tunnelUrl?: string
  ): Promise<void> {
    const now = new Date().toISOString();
    if (tunnelUrl) {
      await db.prepare(`
        UPDATE devices 
        SET last_seen_at = ?, status = ?, tunnel_url = ? 
        WHERE device_id = ?
      `).bind(now, status, tunnelUrl, deviceId).run();
    } else {
      await db.prepare(`
        UPDATE devices 
        SET last_seen_at = ?, status = ? 
        WHERE device_id = ?
      `).bind(now, status, deviceId).run();
    }
  }
}
