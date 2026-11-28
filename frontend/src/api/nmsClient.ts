import type { DeviceRecord, FleetKPIs, AlertRecord, ReRegisterActionResponse, TelemetrySnapshot } from '../types/nms.types';

const API_BASE = import.meta.env.VITE_NMS_API_URL || 'http://127.0.0.1:8787';

export class NmsApiClient {
  private static async request<T>(endpoint: string, options?: RequestInit): Promise<T> {
    const res = await fetch(`${API_BASE}${endpoint}`, {
      ...options,
      headers: {
        'Content-Type': 'application/json',
        ...options?.headers
      }
    });

    if (!res.ok) {
      const err = await res.json().catch(() => ({ message: res.statusText }));
      throw new Error(err.message || `HTTP Error ${res.status}`);
    }

    return res.json() as Promise<T>;
  }

  static async getHealth(): Promise<{ status: string; service: string }> {
    return this.request<{ status: string; service: string }>('/health');
  }

  static async getFleetKPIs(): Promise<FleetKPIs> {
    const res = await this.request<{ success: boolean; kpis: FleetKPIs }>('/api/v1/fleet/kpis');
    return res.kpis;
  }

  static async getDevices(): Promise<DeviceRecord[]> {
    const res = await this.request<{ success: boolean; count: number; devices: DeviceRecord[] }>('/api/v1/devices');
    return res.devices;
  }

  static async getActiveAlerts(): Promise<AlertRecord[]> {
    const res = await this.request<{ success: boolean; count: number; alerts: AlertRecord[] }>('/api/v1/alerts/active');
    return res.alerts;
  }

  static async allowReEnroll(deviceId: string): Promise<ReRegisterActionResponse> {
    return this.request<ReRegisterActionResponse>(`/api/v1/devices/${encodeURIComponent(deviceId)}/allow-re-enroll`, {
      method: 'POST'
    });
  }

  static async lockReEnroll(deviceId: string): Promise<ReRegisterActionResponse> {
    return this.request<ReRegisterActionResponse>(`/api/v1/devices/${encodeURIComponent(deviceId)}/lock-re-enroll`, {
      method: 'POST'
    });
  }

  static async getLatestTelemetry(
    deviceId: string,
    since?: string
  ): Promise<{ snapshot: TelemetrySnapshot | null; notModified: boolean }> {
    const url = new URL(`${API_BASE}/api/v1/telemetry/latest/${encodeURIComponent(deviceId)}`);
    if (since) {
      url.searchParams.set('since', since);
    }

    const res = await fetch(url.toString(), {
      headers: since ? { 'If-Modified-Since': since } : {}
    });

    if (res.status === 304) {
      return { snapshot: null, notModified: true };
    }

    if (!res.ok) {
      if (res.status === 404) {
        return { snapshot: null, notModified: false };
      }
      const err = await res.json().catch(() => ({ message: res.statusText }));
      throw new Error(err.message || `HTTP Error ${res.status}`);
    }

    const data = await res.json() as { success: boolean; snapshot: TelemetrySnapshot };
    return { snapshot: data.snapshot, notModified: false };
  }
}
