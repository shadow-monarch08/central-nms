const DEFAULT_NMS_API_URL = 'http://127.0.0.1:8787';

function normalizeBaseUrl(rawUrl: string | undefined): string {
  const trimmed = (rawUrl || DEFAULT_NMS_API_URL).trim();
  return trimmed.replace(/\/+$/, '');
}

export const ENV = {
  NMS_API_URL: normalizeBaseUrl(import.meta.env.VITE_NMS_API_URL),
  FLEET_POLL_INTERVAL_MS: 15_000,
  TELEMETRY_POLL_INTERVAL_MS: 15_000,
  ADMIN_KEY_STORAGE_KEY: 'nms_admin_api_key',
} as const;
