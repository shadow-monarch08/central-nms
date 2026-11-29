import { DatabaseClient } from '../../infrastructure/db/client';
import { defaultCentralConfig } from '../../config/env';
import { DeviceRepository } from '../../infrastructure/db/repositories/device.repo';
import { VendorRepository } from '../../infrastructure/db/repositories/vendor.repo';
import { GatewayError, InternalServerError, NotFoundError, ValidationError } from '../utils/errors';
import {
  VendorKycStatus,
  VendorOnboardingRequest,
  VendorRecord,
} from '../types/vendor.types';

export interface VendorGatewayOptions {
  gatewayName?: string;
  gatewayUrl?: string;
  clientId?: string;
  clientSecret?: string;
  cashfreeEnv?: 'sandbox' | 'production';
}

function maskPan(pan?: string): string | null {
  if (!pan) return null;
  const clean = pan.trim().toUpperCase();
  if (clean.length < 4) return '****';
  return `${clean.slice(0, 2)}******${clean.slice(-2)}`;
}

function last4Account(accountNumber?: string): string | null {
  if (!accountNumber) return null;
  const clean = accountNumber.trim();
  return clean.slice(-4) || null;
}

function mapCashfreeVendorKycStatus(rawVendor: any): {
  kycStatus: VendorKycStatus;
  cashfreeStatus: string;
} {
  const cfStatus = String(rawVendor?.status || 'PENDING').toUpperCase();
  const kycRaw = String(rawVendor?.kyc_status || rawVendor?.verification_status || '').toUpperCase();

  if (kycRaw === 'VERIFIED' || (cfStatus === 'ACTIVE' && kycRaw === '')) {
    return { kycStatus: 'VERIFIED', cashfreeStatus: cfStatus };
  }
  if (kycRaw === 'ACTION_REQUIRED' || cfStatus === 'ACTION_REQUIRED') {
    return { kycStatus: 'ACTION_REQUIRED', cashfreeStatus: cfStatus };
  }
  if (kycRaw === 'REJECTED' || cfStatus === 'REJECTED' || cfStatus === 'INACTIVE') {
    return { kycStatus: 'REJECTED', cashfreeStatus: cfStatus };
  }
  if (kycRaw === 'UNDER_REVIEW' || kycRaw === 'IN_PROGRESS') {
    return { kycStatus: 'UNDER_REVIEW', cashfreeStatus: cfStatus };
  }
  return { kycStatus: 'UNDER_REVIEW', cashfreeStatus: cfStatus };
}

export class VendorService {
  private static resolveCashfreeBase(options: VendorGatewayOptions = {}) {
    const clientId = options.clientId ?? defaultCentralConfig.CASHFREE_CLIENT_ID;
    const clientSecret = options.clientSecret ?? defaultCentralConfig.CASHFREE_CLIENT_SECRET;
    const env = options.cashfreeEnv ?? defaultCentralConfig.CASHFREE_ENV;
    const defaultBase =
      env === 'production'
        ? 'https://api.cashfree.com/pg'
        : 'https://sandbox.cashfree.com/pg';
    const apiBaseUrl = (
      options.gatewayUrl ||
      defaultCentralConfig.CASHFREE_API_BASE_URL ||
      defaultBase
    ).replace(/\/+$/, '');

    return { clientId, clientSecret, apiBaseUrl };
  }

  static async createAndOnboardVendor(
    db: DatabaseClient,
    req: VendorOnboardingRequest,
    options: VendorGatewayOptions = {}
  ): Promise<VendorRecord> {
    const name = req.name?.trim();
    const email = req.email?.trim();
    const phone = String(req.phone || '').replace(/\D/g, '');
    const accountType = req.accountType;
    const accountNumber = String(req.bank?.accountNumber || '').trim();
    const accountHolder = req.bank?.accountHolder?.trim();
    const ifsc = String(req.bank?.ifsc || '').trim().toUpperCase();
    const pan = req.kycDetails?.pan?.trim().toUpperCase();
    const uidai = req.kycDetails?.uidai ? String(req.kycDetails.uidai).replace(/\D/g, '') : undefined;
    const gst = req.kycDetails?.gst?.trim().toUpperCase();
    const cin = req.kycDetails?.cin?.trim().toUpperCase();

    if (!name || !email || phone.length < 10) {
      throw new ValidationError('VENDOR_INVALID_CONTACT', 'Valid name, email, and 10-digit phone are required');
    }
    if (!['INDIVIDUAL', 'PROPRIETORSHIP', 'BUSINESS'].includes(accountType)) {
      throw new ValidationError('VENDOR_INVALID_ACCOUNT_TYPE', 'accountType must be INDIVIDUAL, PROPRIETORSHIP, or BUSINESS');
    }
    if (!accountNumber || !accountHolder || !/^[A-Z]{4}0[A-Z0-9]{6}$/.test(ifsc)) {
      throw new ValidationError('VENDOR_INVALID_BANK', 'Valid bank accountNumber, accountHolder, and 11-char IFSC are required');
    }
    if (!pan && !uidai) {
      throw new ValidationError('VENDOR_MISSING_KYC_ID', 'Either PAN or Aadhaar (uidai) is required for vendor KYC');
    }
    if (accountType === 'BUSINESS' && !pan) {
      throw new ValidationError('VENDOR_MISSING_PAN', 'PAN is required for BUSINESS vendor onboarding');
    }

    const vendorId = (
      req.vendorId?.trim().replace(/[^a-zA-Z0-9_-]/g, '_') ||
      `vnd_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`
    ).slice(0, 48);

    const commissionRate =
      typeof req.commissionRate === 'number' && req.commissionRate >= 0 && req.commissionRate <= 0.5
        ? req.commissionRate
        : defaultCentralConfig.COMMISSION_PERCENT;

    const verifyAccount = req.verifyAccount !== false;
    const dashboardAccess = req.dashboardAccess === true;
    const scheduleOption = req.scheduleOption ?? 1;

    const gatewayName = (options.gatewayName ?? defaultCentralConfig.PAYMENT_GATEWAY).toLowerCase();
    const { clientId, clientSecret, apiBaseUrl } = this.resolveCashfreeBase(options);

    let kycStatus: VendorKycStatus = 'SUBMITTED';
    let cashfreeStatus = 'PENDING';
    let gatewayResponseNotes: Record<string, any> = {};

    if (gatewayName === 'cashfree' || options.gatewayUrl) {
      if (!clientId || !clientSecret) {
        throw new InternalServerError('GATEWAY_CREDENTIALS_MISSING', 'Cashfree credentials required for vendor onboarding');
      }

      const payload: Record<string, any> = {
        vendor_id: vendorId,
        status: 'ACTIVE',
        name,
        email,
        phone,
        verify_account: verifyAccount,
        dashboard_access: dashboardAccess,
        schedule_option: scheduleOption,
        bank: {
          account_number: accountNumber,
          account_holder: accountHolder,
          ifsc,
        },
        kyc_details: {
          account_type: accountType,
          ...(req.businessType ? { business_type: req.businessType.trim() } : {}),
          ...(pan ? { pan } : {}),
          ...(uidai ? { uidai } : {}),
          ...(gst ? { gst } : {}),
          ...(cin ? { cin } : {}),
        },
      };

      const res = await fetch(`${apiBaseUrl}/easy-split/vendors`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-api-version': '2023-08-01',
          'x-client-id': clientId,
          'x-client-secret': clientSecret,
        },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(8000),
      });

      if (!res.ok) {
        const errText = await res.text().catch(() => 'Unknown error');
        throw new GatewayError(
          `Cashfree Easy Split vendor creation rejected (${res.status}): ${errText}`,
          res.status,
          errText
        );
      }

      const cfData = (await res.json().catch(() => ({}))) as any;
      const mapped = mapCashfreeVendorKycStatus(cfData);
      kycStatus = mapped.kycStatus;
      cashfreeStatus = mapped.cashfreeStatus;
      gatewayResponseNotes = {
        gateway: 'cashfree',
        cfStatus: cfData.status,
      };
    } else {
      // Mock mode simulates immediate verification for local end-to-end testing
      kycStatus = 'VERIFIED';
      cashfreeStatus = 'ACTIVE';
      gatewayResponseNotes = { gateway: gatewayName, simulated: true };
    }

    return VendorRepository.createOrUpdate(db, {
      vendorId,
      name,
      email,
      phone,
      accountType,
      businessType: req.businessType?.trim() || null,
      bankLast4: last4Account(accountNumber),
      bankIfsc: ifsc,
      panMasked: maskPan(pan),
      kycStatus,
      cashfreeStatus,
      verifyAccount,
      dashboardAccess,
      scheduleOption,
      commissionRate,
      notes: gatewayResponseNotes,
    });
  }

  static async listVendors(db: DatabaseClient): Promise<VendorRecord[]> {
    return VendorRepository.listAll(db);
  }

  static async syncVendorKycStatus(
    db: DatabaseClient,
    vendorId: string,
    options: VendorGatewayOptions = {}
  ): Promise<VendorRecord | null> {
    const existing = await VendorRepository.findById(db, vendorId);
    if (!existing) return null;

    const gatewayName = (options.gatewayName ?? defaultCentralConfig.PAYMENT_GATEWAY).toLowerCase();
    const { clientId, clientSecret, apiBaseUrl } = this.resolveCashfreeBase(options);

    if (gatewayName !== 'cashfree' && !options.gatewayUrl) {
      return VendorRepository.updateStatus(db, vendorId, 'VERIFIED', 'ACTIVE');
    }

    if (!clientId || !clientSecret) {
      throw new InternalServerError('GATEWAY_CREDENTIALS_MISSING', 'Cashfree credentials required to sync vendor KYC');
    }

    const res = await fetch(`${apiBaseUrl}/easy-split/vendors/${encodeURIComponent(vendorId)}`, {
      method: 'GET',
      headers: {
        'Content-Type': 'application/json',
        'x-api-version': '2023-08-01',
        'x-client-id': clientId,
        'x-client-secret': clientSecret,
      },
      signal: AbortSignal.timeout(6000),
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => 'Unknown error');
      throw new GatewayError(`Cashfree vendor fetch failed (${res.status}): ${errText}`, res.status, errText);
    }

    const cfData = (await res.json().catch(() => ({}))) as any;
    const mapped = mapCashfreeVendorKycStatus(cfData);

    return VendorRepository.updateStatus(db, vendorId, mapped.kycStatus, mapped.cashfreeStatus, {
      lastSyncedAt: new Date().toISOString(),
      cfStatus: cfData.status,
    });
  }

  static async bindDeviceVendor(
    db: DatabaseClient,
    deviceId: string,
    vendorId: string,
    commissionRate?: number
  ) {
    const device = await DeviceRepository.findById(db, deviceId);
    if (!device) {
      throw new NotFoundError('DEVICE_NOT_FOUND', `Device [${deviceId}] not found`);
    }
    const vendor = await VendorRepository.findById(db, vendorId);
    if (!vendor) {
      throw new NotFoundError('VENDOR_NOT_FOUND', `Vendor [${vendorId}] not found`);
    }
    if (commissionRate !== undefined && (isNaN(commissionRate) || commissionRate < 0 || commissionRate > 0.5)) {
      throw new ValidationError('INVALID_COMMISSION_RATE', 'commissionRate must be between 0 and 0.50');
    }

    await VendorRepository.bindVendorToDevice(db, deviceId, vendorId, commissionRate);
    return {
      success: true,
      deviceId,
      vendorId,
      kycStatus: vendor.kyc_status,
      commissionRate: commissionRate ?? device.commission_rate ?? defaultCentralConfig.COMMISSION_PERCENT,
    };
  }
}
