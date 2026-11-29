export type VendorAccountType = 'INDIVIDUAL' | 'PROPRIETORSHIP' | 'BUSINESS';

export type VendorKycStatus =
  | 'SUBMITTED'
  | 'UNDER_REVIEW'
  | 'VERIFIED'
  | 'ACTION_REQUIRED'
  | 'REJECTED';

export interface VendorOnboardingRequest {
  vendorId?: string;
  name: string;
  email: string;
  phone: string;
  accountType: VendorAccountType;
  businessType?: string;
  scheduleOption?: number;
  dashboardAccess?: boolean;
  verifyAccount?: boolean;
  commissionRate?: number;
  bank: {
    accountNumber: string;
    accountHolder: string;
    ifsc: string;
  };
  kycDetails: {
    pan?: string;
    uidai?: string;
    gst?: string;
    cin?: string;
  };
}

export interface VendorRecord {
  vendor_id: string;
  name: string;
  email: string;
  phone: string;
  account_type: VendorAccountType;
  business_type?: string | null;
  bank_last4?: string | null;
  bank_ifsc?: string | null;
  pan_masked?: string | null;
  kyc_status: VendorKycStatus;
  cashfree_status: string;
  verify_account: number;
  dashboard_access: number;
  schedule_option: number;
  commission_rate: number;
  notes_json?: string | null;
  created_at: string;
  updated_at: string;
}

export interface BindVendorRequest {
  vendorId: string;
  commissionRate?: number;
}
