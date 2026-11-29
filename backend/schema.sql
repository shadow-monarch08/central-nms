-- Central NMS D1 / SQLite Database Schema

CREATE TABLE IF NOT EXISTS devices (
  device_id TEXT PRIMARY KEY,
  device_secret TEXT NOT NULL,
  shop_name TEXT NOT NULL,
  owner_phone TEXT,
  location TEXT,
  local_ip TEXT,
  mac_address TEXT,
  hardware_id TEXT,
  tunnel_url TEXT,
  app_version TEXT,
  claim_status TEXT DEFAULT 'CLAIMED' CHECK(claim_status IN ('CLAIMED', 'REVOKED')),
  allow_re_register INTEGER DEFAULT 0,
  re_registered_at TEXT,
  registered_at TEXT NOT NULL,
  last_seen_at TEXT,
  status TEXT DEFAULT 'offline',
  sub_merchant_id TEXT,
  upi_vpa TEXT,
  commission_rate REAL DEFAULT 0.05
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_devices_hardware_id ON devices(hardware_id);
CREATE INDEX IF NOT EXISTS idx_devices_sub_merchant ON devices(sub_merchant_id);

CREATE TABLE IF NOT EXISTS vendors (
  vendor_id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT NOT NULL,
  phone TEXT NOT NULL,
  account_type TEXT NOT NULL CHECK(account_type IN ('INDIVIDUAL', 'PROPRIETORSHIP', 'BUSINESS')),
  business_type TEXT,
  bank_last4 TEXT,
  bank_ifsc TEXT,
  pan_masked TEXT,
  kyc_status TEXT DEFAULT 'SUBMITTED' CHECK(kyc_status IN ('SUBMITTED', 'UNDER_REVIEW', 'VERIFIED', 'ACTION_REQUIRED', 'REJECTED')),
  cashfree_status TEXT DEFAULT 'PENDING',
  verify_account INTEGER DEFAULT 1,
  dashboard_access INTEGER DEFAULT 0,
  schedule_option INTEGER DEFAULT 1,
  commission_rate REAL DEFAULT 0.05,
  notes_json TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS telemetry_snapshots (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  device_id TEXT NOT NULL,
  cpu_percent REAL,
  memory_percent REAL,
  disk_percent REAL,
  uptime_seconds INTEGER,
  local_ip TEXT,
  wifi_ssid TEXT,
  wifi_signal_dbm INTEGER,
  tunnel_url TEXT,
  printers_json TEXT,
  created_at TEXT NOT NULL,
  FOREIGN KEY (device_id) REFERENCES devices(device_id)
);

CREATE TABLE IF NOT EXISTS alerts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  alert_id TEXT UNIQUE NOT NULL,
  device_id TEXT NOT NULL,
  code TEXT NOT NULL,
  severity TEXT NOT NULL,
  message TEXT NOT NULL,
  metadata_json TEXT,
  status TEXT DEFAULT 'ACTIVE',
  created_at TEXT NOT NULL,
  FOREIGN KEY (device_id) REFERENCES devices(device_id)
);

CREATE TABLE IF NOT EXISTS daily_audits (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  device_id TEXT NOT NULL,
  audit_date TEXT NOT NULL,
  total_jobs INTEGER NOT NULL,
  completed_jobs INTEGER NOT NULL,
  failed_jobs INTEGER NOT NULL,
  total_pages INTEGER NOT NULL,
  color_pages INTEGER NOT NULL,
  bw_pages INTEGER NOT NULL,
  total_revenue REAL NOT NULL,
  incidents_json TEXT,
  signature TEXT NOT NULL,
  is_verified INTEGER DEFAULT 1,
  created_at TEXT NOT NULL,
  FOREIGN KEY (device_id) REFERENCES devices(device_id),
  UNIQUE(device_id, audit_date)
);

CREATE INDEX IF NOT EXISTS idx_telemetry_device_id ON telemetry_snapshots(device_id);
CREATE INDEX IF NOT EXISTS idx_telemetry_created_at ON telemetry_snapshots(created_at);
CREATE INDEX IF NOT EXISTS idx_alerts_device_id ON alerts(device_id);
CREATE INDEX IF NOT EXISTS idx_alerts_status ON alerts(status);
CREATE INDEX IF NOT EXISTS idx_daily_audits_device_date ON daily_audits(device_id, audit_date);

CREATE TABLE IF NOT EXISTS platform_orders (
  order_id TEXT PRIMARY KEY,
  device_id TEXT NOT NULL,
  job_id TEXT NOT NULL,
  amount_paise INTEGER NOT NULL,
  commission_paise INTEGER NOT NULL,
  currency TEXT DEFAULT 'INR',
  status TEXT DEFAULT 'created',
  checkout_url TEXT,
  notes_json TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT,
  FOREIGN KEY (device_id) REFERENCES devices(device_id)
);

CREATE TABLE IF NOT EXISTS payments (
  payment_id TEXT PRIMARY KEY,
  order_id TEXT NOT NULL,
  device_id TEXT NOT NULL,
  amount_paise INTEGER NOT NULL,
  status TEXT NOT NULL,
  method TEXT,
  gateway_fee_paise INTEGER,
  raw_payload_json TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT,
  FOREIGN KEY (order_id) REFERENCES platform_orders(order_id),
  FOREIGN KEY (device_id) REFERENCES devices(device_id)
);

CREATE INDEX IF NOT EXISTS idx_platform_orders_device_id ON platform_orders(device_id);
CREATE INDEX IF NOT EXISTS idx_platform_orders_job_id ON platform_orders(job_id);
CREATE INDEX IF NOT EXISTS idx_payments_order_id ON payments(order_id);
CREATE INDEX IF NOT EXISTS idx_payments_device_id ON payments(device_id);
