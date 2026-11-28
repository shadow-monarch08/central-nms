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
