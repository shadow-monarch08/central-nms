import { DatabaseClient } from '../../infrastructure/db/client';
import { TelemetryRepository } from '../../infrastructure/db/repositories/telemetry.repo';
import { DeviceRepository } from '../../infrastructure/db/repositories/device.repo';
import { TelemetryPayload, TelemetryRecord } from '../types/telemetry.types';

export class TelemetryService {
  static async record(db: DatabaseClient, data: TelemetryPayload): Promise<{ receivedAt: string }> {
    // 1. Insert snapshot into time-series table
    await TelemetryRepository.insert(db, data);

    // 2. Evaluate status
    let status: 'online' | 'warning' = 'online';
    if (data.vitals.diskPercent > 90) {
      status = 'warning';
    } else if (data.printers.some(p => p.status === 'error' || p.status === 'stopped')) {
      status = 'warning';
    }

    // 3. Update device last seen & tunnel URL
    await DeviceRepository.updateLastSeen(
      db,
      data.nodeId,
      status,
      data.network.tunnelUrl
    );

    return { receivedAt: new Date().toISOString() };
  }

  static async getLatest(
    db: DatabaseClient,
    deviceId: string,
    since?: string
  ): Promise<{ found: boolean; snapshot: TelemetryRecord | null; notModified: boolean }> {
    const snapshot = await TelemetryRepository.findLatestByDeviceId(db, deviceId);
    if (!snapshot) {
      return { found: false, snapshot: null, notModified: false };
    }

    if (since && snapshot.created_at <= since) {
      return { found: true, snapshot: null, notModified: true };
    }

    return { found: true, snapshot, notModified: false };
  }
}
