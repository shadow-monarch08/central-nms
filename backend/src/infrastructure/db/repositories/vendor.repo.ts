import { DatabaseClient } from '../client';
import { VendorKycStatus, VendorRecord, VendorAccountType } from '../../../app/types/vendor.types';

export class VendorRepository {
  static async createOrUpdate(
    db: DatabaseClient,
    vendor: {
      vendorId: string;
      name: string;
      email: string;
      phone: string;
      accountType: VendorAccountType;
      businessType?: string | null;
      bankLast4?: string | null;
      bankIfsc?: string | null;
      panMasked?: string | null;
      kycStatus: VendorKycStatus;
      cashfreeStatus: string;
      verifyAccount: boolean;
      dashboardAccess: boolean;
      scheduleOption: number;
      commissionRate: number;
      notes?: Record<string, any>;
    }
  ): Promise<VendorRecord> {
    const now = new Date().toISOString();
    const notesJson = vendor.notes ? JSON.stringify(vendor.notes) : null;

    const query = `
      INSERT INTO vendors (
        vendor_id, name, email, phone, account_type, business_type,
        bank_last4, bank_ifsc, pan_masked, kyc_status, cashfree_status,
        verify_account, dashboard_access, schedule_option, commission_rate,
        notes_json, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(vendor_id) DO UPDATE SET
        name = excluded.name,
        email = excluded.email,
        phone = excluded.phone,
        account_type = excluded.account_type,
        business_type = COALESCE(excluded.business_type, vendors.business_type),
        bank_last4 = COALESCE(excluded.bank_last4, vendors.bank_last4),
        bank_ifsc = COALESCE(excluded.bank_ifsc, vendors.bank_ifsc),
        pan_masked = COALESCE(excluded.pan_masked, vendors.pan_masked),
        kyc_status = excluded.kyc_status,
        cashfree_status = excluded.cashfree_status,
        commission_rate = excluded.commission_rate,
        notes_json = COALESCE(excluded.notes_json, vendors.notes_json),
        updated_at = excluded.updated_at
      RETURNING *
    `;

    const row = await db
      .prepare(query)
      .bind(
        vendor.vendorId,
        vendor.name,
        vendor.email,
        vendor.phone,
        vendor.accountType,
        vendor.businessType || null,
        vendor.bankLast4 || null,
        vendor.bankIfsc || null,
        vendor.panMasked || null,
        vendor.kycStatus,
        vendor.cashfreeStatus,
        vendor.verifyAccount ? 1 : 0,
        vendor.dashboardAccess ? 1 : 0,
        vendor.scheduleOption,
        vendor.commissionRate,
        notesJson,
        now,
        now
      )
      .first<VendorRecord>();

    if (!row) {
      const fallback = await this.findById(db, vendor.vendorId);
      if (!fallback) {
        throw new Error(`Failed to persist vendor ${vendor.vendorId}`);
      }
      return fallback;
    }

    return row;
  }

  static async findById(db: DatabaseClient, vendorId: string): Promise<VendorRecord | null> {
    return await db
      .prepare('SELECT * FROM vendors WHERE vendor_id = ?')
      .bind(vendorId)
      .first<VendorRecord>();
  }

  static async listAll(db: DatabaseClient): Promise<VendorRecord[]> {
    const { results } = await db
      .prepare('SELECT * FROM vendors ORDER BY created_at DESC')
      .all<VendorRecord>();
    return results || [];
  }

  static async updateStatus(
    db: DatabaseClient,
    vendorId: string,
    kycStatus: VendorKycStatus,
    cashfreeStatus: string,
    notes?: Record<string, any>
  ): Promise<VendorRecord | null> {
    const now = new Date().toISOString();
    const notesJson = notes ? JSON.stringify(notes) : null;
    await db
      .prepare(
        `UPDATE vendors
         SET kyc_status = ?, cashfree_status = ?, notes_json = COALESCE(?, notes_json), updated_at = ?
         WHERE vendor_id = ?`
      )
      .bind(kycStatus, cashfreeStatus, notesJson, now, vendorId)
      .run();

    return this.findById(db, vendorId);
  }

  static async bindVendorToDevice(
    db: DatabaseClient,
    deviceId: string,
    vendorId: string,
    commissionRate?: number
  ): Promise<void> {
    if (commissionRate !== undefined) {
      await db
        .prepare('UPDATE devices SET sub_merchant_id = ?, commission_rate = ? WHERE device_id = ?')
        .bind(vendorId, commissionRate, deviceId)
        .run();
    } else {
      await db
        .prepare('UPDATE devices SET sub_merchant_id = ? WHERE device_id = ?')
        .bind(vendorId, deviceId)
        .run();
    }
  }
}
