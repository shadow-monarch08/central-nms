import { DatabaseClient } from '../../infrastructure/db/client';
import { AlertRepository } from '../../infrastructure/db/repositories/alert.repo';
import { DeviceRepository } from '../../infrastructure/db/repositories/device.repo';
import { AlertPayload, AlertCode } from '../types/alert.types';

const ALLOWED_CODES: AlertCode[] = [
  'PAID_JOB_ABORTED',
  'TOTAL_FLEET_BLACKOUT',
  'STORAGE_CRITICAL_HALT'
];

export class AlertService {
  static async record(db: DatabaseClient, data: AlertPayload): Promise<void> {
    if (!ALLOWED_CODES.includes(data.code)) {
      throw new Error(`Invalid alert code: ${data.code}. Only latched critical alerts are accepted.`);
    }

    // 1. Insert alert
    await AlertRepository.insert(db, data);

    // 2. Mark node status as warning
    await DeviceRepository.updateLastSeen(db, data.nodeId, 'warning');
  }

  static async listActive(db: DatabaseClient) {
    return await AlertRepository.findActiveAlerts(db);
  }
}
