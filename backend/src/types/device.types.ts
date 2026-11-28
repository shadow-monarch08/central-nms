export interface DeviceRegistrationRequest {
  shopName: string;
  hardwareId?: string;
  macAddress?: string;
  ownerPhone?: string;
  location?: string;
  localIp?: string;
  tunnelUrl?: string;
  appVersion?: string;
  subMerchantId?: string;
  upiVpa?: string;
  commissionRate?: number;
}

export interface DeviceRegistrationResponse {
  success: boolean;
  deviceId: string;
  deviceSecret: string;
  heartbeatIntervalSeconds: number;
  auditScheduleCron: string;
  isReRegistration?: boolean;
  message: string;
}

export interface ReRegisterActionResponse {
  success: boolean;
  deviceId: string;
  allowReRegister: boolean;
  message: string;
}

export interface DeviceRecord {
  device_id: string;
  device_secret: string;
  shop_name: string;
  owner_phone?: string | null;
  location?: string | null;
  local_ip?: string | null;
  mac_address?: string | null;
  hardware_id?: string | null;
  tunnel_url?: string | null;
  app_version?: string | null;
  claim_status: 'CLAIMED' | 'REVOKED';
  allow_re_register: number;
  re_registered_at?: string | null;
  registered_at: string;
  last_seen_at?: string | null;
  status: 'online' | 'warning' | 'offline';
  sub_merchant_id?: string | null;
  upi_vpa?: string | null;
  commission_rate?: number | null;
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
