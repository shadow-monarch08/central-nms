export interface AuditSummary {
  totalJobs: number;
  completedJobs: number;
  failedJobs: number;
  totalPages: number;
  colorPages: number;
  bwPages: number;
  totalRevenue: number;
}

export interface IncidentsRollup {
  totalPaperJams: number;
  quarantineEvents: number;
  storageFailsafeTriggered: boolean;
  peakCpuPercent?: number;
  peakDiskPercent?: number;
}

export interface AuditPayload {
  nodeId: string;
  auditDate: string; // 'YYYY-MM-DD'
  summary: AuditSummary;
  incidentsRollup?: IncidentsRollup;
  signature: string;
}

export interface AuditRecord {
  id: number;
  device_id: string;
  audit_date: string;
  total_jobs: number;
  completed_jobs: number;
  failed_jobs: number;
  total_pages: number;
  color_pages: number;
  bw_pages: number;
  total_revenue: number;
  incidents_json?: string | null;
  signature: string;
  is_verified: number;
  created_at: string;
}
