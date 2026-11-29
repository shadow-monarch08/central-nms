export interface SystemVitals {
  cpuPercent: number;
  memoryPercent: number;
  diskPercent: number;
  uptimeSeconds: number;
}

export interface NetworkTelemetry {
  localIp: string;
  wifiSsid?: string;
  wifiSignalDbm?: number;
  tunnelUrl?: string;
}

export interface PrinterTelemetry {
  name: string;
  status: 'idle' | 'printing' | 'stopped' | 'error' | 'unknown';
  isDefault: boolean;
  activeJobsCount: number;
}

export interface TelemetryPayload {
  nodeId: string;
  timestamp: string;
  vitals: SystemVitals;
  network: NetworkTelemetry;
  printers: PrinterTelemetry[];
}

export interface TelemetryRecord {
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
  printers_json: string;
  created_at: string;
}
