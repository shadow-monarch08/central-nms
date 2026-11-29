import { DatabaseClient } from '../../infrastructure/db/client';
import { DeviceService } from './device.service';
import { AlertRepository } from '../../infrastructure/db/repositories/alert.repo';
import { AuditRepository } from '../../infrastructure/db/repositories/audit.repo';
import { FleetKPIs } from '../types/device.types';

export class FleetService {
  static async getKPIs(db: DatabaseClient): Promise<FleetKPIs> {
    const devices = await DeviceService.listAll(db);
    const today = new Date().toISOString().split('T')[0];

    let onlineNodes = 0;
    let warningNodes = 0;
    let offlineNodes = 0;

    for (const d of devices) {
      if (d.status === 'online') onlineNodes++;
      else if (d.status === 'warning') warningNodes++;
      else offlineNodes++;
    }

    const activeAlertsCount = await AlertRepository.countActive(db);
    const { totalPages, totalRevenue } = await AuditRepository.getFleetDailyTotals(db, today);

    return {
      totalNodes: devices.length,
      onlineNodes,
      warningNodes,
      offlineNodes,
      activeAlertsCount,
      todayTotalPages: totalPages,
      todayRevenue: totalRevenue
    };
  }
}
