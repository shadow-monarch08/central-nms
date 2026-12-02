import { apiClient, ApiError } from './apiClient';
import { mapApiError } from './errorMapper';
import type {
  AlertRecord,
  CheckoutSessionData,
  CheckoutStatusData,
  DeviceRecord,
  FleetKPIs,
  ReRegisterActionResponse,
  TelemetrySnapshot,
  VendorCreatePayload,
  VendorRecord,
} from '../types';

export interface TelemetryLatestResult {
  notModified: boolean;
  snapshot?: TelemetrySnapshot | null;
}

export interface BindDeviceVendorResult {
  success: boolean;
  deviceId: string;
  vendorId: string;
  kycStatus: string;
}

function adminHeaders(adminKey: string): Record<string, string> {
  return { 'x-admin-key': adminKey };
}

export const nmsApi = {
  async getHealth(): Promise<{ status: string; service: string }> {
    return apiClient.get<{ status: string; service: string }>('/health', { skipGlobalError: true });
  },

  async getKpis(): Promise<{ success: boolean; kpis: FleetKPIs }> {
    return apiClient.get<{ success: boolean; kpis: FleetKPIs }>('/api/v1/fleet/kpis', { skipGlobalError: true });
  },

  async getDevices(): Promise<{ success: boolean; count: number; devices: DeviceRecord[] }> {
    return apiClient.get<{ success: boolean; count: number; devices: DeviceRecord[] }>('/api/v1/devices', {
      skipGlobalError: true,
    });
  },

  async getActiveAlerts(): Promise<{ success: boolean; count: number; alerts: AlertRecord[] }> {
    return apiClient.get<{ success: boolean; count: number; alerts: AlertRecord[] }>('/api/v1/alerts/active', {
      skipGlobalError: true,
    });
  },

  async allowReEnroll(deviceId: string): Promise<ReRegisterActionResponse> {
    return apiClient.post<ReRegisterActionResponse>(`/api/v1/devices/${encodeURIComponent(deviceId)}/allow-re-enroll`, {});
  },

  async lockReEnroll(deviceId: string): Promise<ReRegisterActionResponse> {
    return apiClient.post<ReRegisterActionResponse>(`/api/v1/devices/${encodeURIComponent(deviceId)}/lock-re-enroll`, {});
  },

  async getLatestTelemetry(deviceId: string, since?: string): Promise<TelemetryLatestResult> {
    const query = since ? `?since=${encodeURIComponent(since)}` : '';
    const headers: Record<string, string> = {};
    if (since) {
      headers['If-Modified-Since'] = new Date(since).toUTCString();
    }

    const response = await apiClient.getRaw(
      `/api/v1/telemetry/latest/${encodeURIComponent(deviceId)}${query}`,
      { headers, skipGlobalError: true }
    );

    if (response.status === 304) {
      return { notModified: true };
    }
    if (response.status === 404) {
      return { notModified: false, snapshot: null };
    }

    const payload = await response.json().catch(() => null);
    if (!response.ok) {
      const mapped = mapApiError(payload);
      throw new ApiError(mapped.description || `HTTP ${response.status}`, response.status, mapped.code);
    }

    return {
      notModified: false,
      snapshot: (payload as { snapshot?: TelemetrySnapshot | null })?.snapshot ?? null,
    };
  },

  async listVendors(adminKey: string): Promise<{ success: boolean; vendors: VendorRecord[] }> {
    return apiClient.get<{ success: boolean; vendors: VendorRecord[] }>('/api/v1/vendors', {
      headers: adminHeaders(adminKey),
    });
  },

  async createVendor(adminKey: string, payload: VendorCreatePayload): Promise<{ success: boolean; vendor: VendorRecord }> {
    return apiClient.post<{ success: boolean; vendor: VendorRecord }>('/api/v1/vendors', payload, {
      headers: adminHeaders(adminKey),
    });
  },

  async syncVendor(adminKey: string, vendorId: string): Promise<{ success: boolean; vendor: VendorRecord }> {
    return apiClient.get<{ success: boolean; vendor: VendorRecord }>(
      `/api/v1/vendors/${encodeURIComponent(vendorId)}/sync`,
      { headers: adminHeaders(adminKey) }
    );
  },

  async bindDeviceVendor(
    adminKey: string,
    deviceId: string,
    vendorId: string,
    commissionRate?: number
  ): Promise<BindDeviceVendorResult> {
    return apiClient.post<BindDeviceVendorResult>(
      `/api/v1/devices/${encodeURIComponent(deviceId)}/bind-vendor`,
      { vendorId, commissionRate },
      { headers: adminHeaders(adminKey) }
    );
  },

  async getCheckoutSession(orderId: string): Promise<CheckoutSessionData> {
    return apiClient.get<CheckoutSessionData>(`/checkout/${encodeURIComponent(orderId)}/session`, {
      skipGlobalError: true,
    });
  },

  async getCheckoutStatus(orderId: string): Promise<CheckoutStatusData> {
    return apiClient.get<CheckoutStatusData>(`/checkout/${encodeURIComponent(orderId)}/status`, {
      skipGlobalError: true,
    });
  },
};

export function buildKioskReturnUrl(origin: string, orderId: string, cfStatus?: string): string {
  const base = `${origin.replace(/\/+$/, '')}/?order_id=${encodeURIComponent(orderId)}&cf_return=true`;
  return cfStatus ? `${base}&cf_status=${encodeURIComponent(cfStatus)}` : base;
}
