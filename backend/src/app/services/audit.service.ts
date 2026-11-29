import { DatabaseClient } from '../../infrastructure/db/client';
import { AuditRepository } from '../../infrastructure/db/repositories/audit.repo';
import { DeviceRepository } from '../../infrastructure/db/repositories/device.repo';
import { AuditPayload } from '../types/audit.types';
import { verifyHmac } from '../utils/crypto';

export class AuditService {
  static async verifyHmac(secret: string, message: string, signature: string): Promise<boolean> {
    return verifyHmac(secret, message, signature);
  }

  static async reconcile(
    db: DatabaseClient,
    data: AuditPayload
  ): Promise<{ reconciled: boolean; isVerified: boolean }> {
    const secret = await DeviceRepository.findSecret(db, data.nodeId);
    if (!secret) {
      throw new Error(`Device ${data.nodeId} not registered.`);
    }

    // Canonical message string: date + totalJobs + totalRevenue + totalPages
    const canonicalMessage = `${data.auditDate}:${data.summary.totalJobs}:${data.summary.totalRevenue}:${data.summary.totalPages}`;
    const isVerified = await this.verifyHmac(secret, canonicalMessage, data.signature);

    await AuditRepository.upsert(db, data, isVerified);

    return {
      reconciled: true,
      isVerified
    };
  }
}
