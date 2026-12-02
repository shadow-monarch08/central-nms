function resolveNmsApiUrl(): string {
  const explicit = import.meta.env.VITE_NMS_API_URL;
  if (typeof explicit === 'string' && explicit.trim()) {
    return explicit.trim().replace(/\/+$/, '');
  }
  // Empty base uses same-origin paths (/checkout/:id/session, /api/v1/...) across ngrok, Workers, and Vite proxy
  return '';
}

export const ENV = {
  NMS_API_URL: resolveNmsApiUrl(),
  FLEET_POLL_INTERVAL_MS: 15_000,
  TELEMETRY_POLL_INTERVAL_MS: 15_000,
  CHECKOUT_POLL_INTERVAL_MS: 2_000,
  ADMIN_KEY_STORAGE_KEY: 'nms_admin_api_key',
} as const;
