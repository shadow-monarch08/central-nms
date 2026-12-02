export interface DeviceRecord {
  device_id: string;
  device_secret?: string;
  shop_name: string;
  owner_phone?: string | null;
  location?: string | null;
  local_ip?: string | null;
  mac_address?: string | null;
  hardware_id?: string | null;
  tunnel_url?: string | null;
  app_version?: string | null;
  claim_status: 'CLAIMED' | 'REVOKED';
  allow_re_register: number; // 0 or 1
  re_registered_at?: string | null;
  registered_at: string;
  last_seen_at?: string | null;
  status: 'online' | 'warning' | 'offline';
  sub_merchant_id?: string | null;
  commission_rate?: number | null;
}

export type VendorAccountType = 'INDIVIDUAL' | 'PROPRIETORSHIP' | 'BUSINESS';

export type VendorKycStatus =
  | 'SUBMITTED'
  | 'UNDER_REVIEW'
  | 'VERIFIED'
  | 'ACTION_REQUIRED'
  | 'REJECTED';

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
  commission_rate: number;
  created_at: string;
  updated_at: string;
}

export interface VendorCreatePayload {
  vendorId?: string;
  name: string;
  email: string;
  phone: string;
  accountType: VendorAccountType;
  businessType?: string;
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

export interface FleetKPIs {
  totalNodes: number;
  onlineNodes: number;
  warningNodes: number;
  offlineNodes: number;
  activeAlertsCount: number;
  todayTotalPages: number;
  todayRevenue: number;
}

export interface AlertRecord {
  id: number;
  alert_id: string;
  device_id: string;
  code: string;
  severity: 'CRITICAL' | 'WARNING';
  message: string;
  metadata_json?: string | null;
  status: 'ACTIVE' | 'RESOLVED';
  created_at: string;
}

export interface ReRegisterActionResponse {
  success: boolean;
  deviceId: string;
  allowReRegister: boolean;
  message: string;
}

export interface PrinterTelemetry {
  name: string;
  status: 'idle' | 'printing' | 'stopped' | 'error' | 'unknown';
  isDefault: boolean;
  activeJobsCount: number;
}

export interface TelemetrySnapshot {
  id: number;
  device_id: string;
  cpu_percent: number;
  memory_percent: number;
  disk_percent: number;
  uptime_seconds: number;
  local_ip: string;
  wifi_ssid?: string | null;
  wifi_signal_dbm?: number | null;
  tunnel_url?: string | null;
  printers: PrinterTelemetry[];
  created_at: string;
}

export interface CheckoutSessionData {
  success: boolean;
  orderId: string;
  status: 'pending' | 'paid' | 'failed' | 'refunded';
  orderStatus: string;
  amountPaise: number;
  amountInr: string;
  currency: string;
  tokenDisplay: string;
  deviceId: string;
  shopName: string;
  gateway: 'cashfree' | 'razorpay' | 'mock';
  isTestMode: boolean;
  paymentSessionId?: string | null;
  razorpayKeyId?: string | null;
  returnOrigin?: string | null;
}

export interface CheckoutStatusData {
  orderId: string;
  status: 'pending' | 'paid' | 'failed' | 'refunded';
  orderStatus?: string;
}
