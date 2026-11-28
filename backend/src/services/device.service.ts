import { DatabaseClient } from '../db/client';
import { DeviceRepository } from '../db/repositories/device.repo';
import {
  DeviceRegistrationRequest,
  DeviceRegistrationResponse,
  DeviceRecord,
  ReRegisterActionResponse
} from '../types/device.types';

export class DeviceService {
  private static generateSecret(): string {
    const secretBytes = new Uint8Array(24);
    crypto.getRandomValues(secretBytes);
    const secretHex = Array.from(secretBytes)
      .map(b => b.toString(16).padStart(2, '0'))
      .join('');
    return `sec_${secretHex}`;
  }

  private static generateDeviceId(): string {
    const randBytes = new Uint8Array(3);
    crypto.getRandomValues(randBytes);
    const suffix = Array.from(randBytes)
      .map(b => b.toString(16).padStart(2, '0'))
      .join('');
    return `pi-node-${suffix}`;
  }

  static async register(
    db: DatabaseClient,
    data: DeviceRegistrationRequest
  ): Promise<DeviceRegistrationResponse> {
    const hardwareId = data.hardwareId || data.macAddress;
    if (!hardwareId) {
      const err: any = new Error('hardwareId or macAddress is required to bind device claim');
      err.status = 400;
      throw err;
    }

    // Check if this hardware is already registered/claimed
    const existing = await DeviceRepository.findByHardwareId(db, hardwareId);

    if (existing) {
      // If hardware is already claimed and admin has NOT authorized re-registration
      if (!existing.allow_re_register) {
        const err: any = new Error(
          `Hardware [${hardwareId}] is already claimed by device [${existing.device_id}]. Re-registration is locked. Contact Central NMS admin to authorize re-enrollment.`
        );
        err.status = 409;
        err.code = 'ALREADY_CLAIMED';
        throw err;
      }

      // Admin BYPASS granted: Re-commission the existing node
      const newSecret = this.generateSecret();
      await DeviceRepository.reCommission(db, existing.device_id, newSecret, data);

      return {
        success: true,
        deviceId: existing.device_id,
        deviceSecret: newSecret,
        heartbeatIntervalSeconds: 60,
        auditScheduleCron: '59 23 * * *',
        isReRegistration: true,
        message: 'Device re-enrolled successfully via admin authorization'
      };
    }

    // First-time enrollment
    const deviceId = this.generateDeviceId();
    const deviceSecret = this.generateSecret();

    await DeviceRepository.create(db, deviceId, deviceSecret, data, hardwareId);

    return {
      success: true,
      deviceId,
      deviceSecret,
      heartbeatIntervalSeconds: 60,
      auditScheduleCron: '59 23 * * *',
      isReRegistration: false,
      message: 'Device provisioned successfully'
    };
  }

  static async toggleReRegistration(
    db: DatabaseClient,
    deviceId: string,
    allow: boolean
  ): Promise<ReRegisterActionResponse> {
    const device = await DeviceRepository.findById(db, deviceId);
    if (!device) {
      const err: any = new Error(`Device [${deviceId}] not found`);
      err.status = 404;
      throw err;
    }

    await DeviceRepository.setAllowReRegister(db, deviceId, allow);

    return {
      success: true,
      deviceId,
      allowReRegister: allow,
      message: allow
        ? `Re-registration unlocked for device [${deviceId}]. Next enrollment call with matching hardware ID will succeed.`
        : `Re-registration locked for device [${deviceId}].`
    };
  }

  static async listAll(db: DatabaseClient): Promise<DeviceRecord[]> {
    const devices = await DeviceRepository.findAll(db);
    const now = Date.now();
    const OFFLINE_THRESHOLD_MS = 90 * 1000; // 90 seconds

    return devices.map(d => {
      let status: 'online' | 'warning' | 'offline' = 'offline';
      if (d.last_seen_at) {
        const lastSeenTime = new Date(d.last_seen_at).getTime();
        if (now - lastSeenTime <= OFFLINE_THRESHOLD_MS) {
          status = d.status || 'online';
        }
      }
      return { ...d, status };
    });
  }

  static async getById(db: DatabaseClient, deviceId: string): Promise<DeviceRecord | null> {
    return await DeviceRepository.findById(db, deviceId);
  }
}
