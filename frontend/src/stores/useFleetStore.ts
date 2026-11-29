import { create } from 'zustand';
import { toast } from '../context/ToastContext';
import { nmsApi } from '../services/nmsApi';
import type { AlertRecord, DeviceRecord, FleetKPIs } from '../types';

interface FleetState {
  kpis: FleetKPIs | null;
  devices: DeviceRecord[];
  alerts: AlertRecord[];
  isLoading: boolean;
  isRefreshing: boolean;
  error: string | null;
  lastSyncTime: string;
  searchQuery: string;
  selectedDeviceId: string | null;
  actionBusyId: string | null;

  setSearchQuery: (query: string) => void;
  setSelectedDeviceId: (deviceId: string | null) => void;
  loadData: (isManual?: boolean) => Promise<void>;
  toggleReEnroll: (device: DeviceRecord) => Promise<void>;
}

export const useFleetStore = create<FleetState>((set, get) => ({
  kpis: null,
  devices: [],
  alerts: [],
  isLoading: true,
  isRefreshing: false,
  error: null,
  lastSyncTime: 'Syncing...',
  searchQuery: '',
  selectedDeviceId: null,
  actionBusyId: null,

  setSearchQuery: (query) => set({ searchQuery: query }),

  setSelectedDeviceId: (deviceId) => set({ selectedDeviceId: deviceId }),

  loadData: async (isManual = false) => {
    if (isManual) {
      set({ isRefreshing: true });
    }
    try {
      const [kpiRes, devRes, alertRes] = await Promise.all([
        nmsApi.getKpis(),
        nmsApi.getDevices(),
        nmsApi.getActiveAlerts(),
      ]);
      set({
        kpis: kpiRes.kpis,
        devices: devRes.devices,
        alerts: alertRes.alerts,
        error: null,
        lastSyncTime: new Date().toLocaleTimeString(),
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to reach Central NMS API';
      set({ error: message });
    } finally {
      set({ isLoading: false, isRefreshing: false });
    }
  },

  toggleReEnroll: async (device) => {
    const isCurrentlyUnlocked = device.allow_re_register === 1;
    set({ actionBusyId: device.device_id });
    try {
      if (isCurrentlyUnlocked) {
        await nmsApi.lockReEnroll(device.device_id);
        toast.info('Provision Gate Locked', `${device.shop_name} (${device.device_id}) re-locked.`);
      } else {
        await nmsApi.allowReEnroll(device.device_id);
        toast.success('Re-Enrollment Authorized', `${device.shop_name} (${device.device_id}) unlocked.`);
      }
      await get().loadData(true);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Hardware claim gate update failed';
      set({ error: message });
    } finally {
      set({ actionBusyId: null });
    }
  },
}));
