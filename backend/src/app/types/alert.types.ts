export type AlertCode = 'PAID_JOB_ABORTED' | 'TOTAL_FLEET_BLACKOUT' | 'STORAGE_CRITICAL_HALT';
export type AlertSeverity = 'CRITICAL' | 'EMERGENCY';

export interface AlertMetadata {
  jobId?: string;
  amountPaid?: number;
  printerName?: string;
  reason?: string;
  diskPercent?: number;
  [key: string]: any;
}

export interface AlertPayload {
  nodeId: string;
  alertId: string;
  code: AlertCode;
  severity: AlertSeverity;
  message: string;
  metadata?: AlertMetadata;
  timestamp: string;
}

export interface AlertRecord {
  id: number;
  alert_id: string;
  device_id: string;
  code: string;
  severity: string;
  message: string;
  metadata_json?: string | null;
  status: 'ACTIVE' | 'RESOLVED';
  created_at: string;
}
