import { create } from 'zustand';
import { ENV } from '../config/env';
import { toast } from '../context/ToastContext';
import { nmsApi } from '../services/nmsApi';
import type { VendorCreatePayload, VendorRecord } from '../types';

function readStoredAdminKey(): string {
  try {
    return sessionStorage.getItem(ENV.ADMIN_KEY_STORAGE_KEY) || '';
  } catch {
    return '';
  }
}

function writeStoredAdminKey(key: string): void {
  try {
    if (key.trim()) {
      sessionStorage.setItem(ENV.ADMIN_KEY_STORAGE_KEY, key.trim());
    } else {
      sessionStorage.removeItem(ENV.ADMIN_KEY_STORAGE_KEY);
    }
  } catch {
    // Ignore storage unavailability in sandboxed browsers
  }
}

interface MerchantState {
  adminKey: string;
  vendors: VendorRecord[];
  isLoading: boolean;
  isSubmitting: boolean;
  syncingVendorId: string | null;
  bindingDeviceId: string | null;
  error: string | null;

  setAdminKey: (key: string) => void;
  loadVendors: () => Promise<void>;
  createVendor: (payload: VendorCreatePayload) => Promise<VendorRecord | null>;
  syncVendor: (vendorId: string) => Promise<void>;
  bindDeviceVendor: (deviceId: string, vendorId: string, commissionRate?: number) => Promise<boolean>;
}

export const useMerchantStore = create<MerchantState>((set, get) => ({
  adminKey: readStoredAdminKey(),
  vendors: [],
  isLoading: false,
  isSubmitting: false,
  syncingVendorId: null,
  bindingDeviceId: null,
  error: null,

  setAdminKey: (key) => {
    writeStoredAdminKey(key);
    set({ adminKey: key, error: null });
  },

  loadVendors: async () => {
    const key = get().adminKey.trim();
    if (!key) {
      set({ vendors: [], error: null });
      return;
    }

    set({ isLoading: true, error: null });
    try {
      const res = await nmsApi.listVendors(key);
      set({ vendors: res.vendors || [], error: null });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to fetch sub-merchants ledger';
      set({ error: message });
    } finally {
      set({ isLoading: false });
    }
  },

  createVendor: async (payload) => {
    const key = get().adminKey.trim();
    if (!key) {
      toast.warning('Admin Key Required', 'Enter your Central NMS Admin API key before onboarding a vendor.');
      return null;
    }

    set({ isSubmitting: true, error: null });
    try {
      const res = await nmsApi.createVendor(key, payload);
      const created = res.vendor;
      set((state) => ({
        vendors: [created, ...state.vendors.filter((v) => v.vendor_id !== created.vendor_id)],
        error: null,
      }));
      toast.success('Sub-Merchant Created', `${created.name} (${created.vendor_id}) registered.`);
      return created;
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to create Easy Split vendor';
      set({ error: message });
      return null;
    } finally {
      set({ isSubmitting: false });
    }
  },

  syncVendor: async (vendorId) => {
    const key = get().adminKey.trim();
    if (!key) {
      toast.warning('Admin Key Required', 'Enter your Central NMS Admin API key to sync KYC status.');
      return;
    }

    set({ syncingVendorId: vendorId, error: null });
    try {
      const res = await nmsApi.syncVendor(key, vendorId);
      const updated = res.vendor;
      set((state) => ({
        vendors: state.vendors.map((v) => (v.vendor_id === vendorId ? updated : v)),
        error: null,
      }));
      toast.success('KYC Status Synced', `${updated.vendor_id}: ${updated.kyc_status}`);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to sync KYC status';
      set({ error: message });
    } finally {
      set({ syncingVendorId: null });
    }
  },

  bindDeviceVendor: async (deviceId, vendorId, commissionRate) => {
    const key = get().adminKey.trim();
    if (!key) {
      toast.warning('Admin Key Required', 'Enter your Central NMS Admin API key before binding a kiosk.');
      return false;
    }

    set({ bindingDeviceId: deviceId, error: null });
    try {
      const res = await nmsApi.bindDeviceVendor(key, deviceId, vendorId, commissionRate);
      toast.success('Kiosk Split Bound', `${res.deviceId} -> ${res.vendorId} (${res.kycStatus})`);
      return true;
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to bind kiosk to sub-merchant';
      set({ error: message });
      return false;
    } finally {
      set({ bindingDeviceId: null });
    }
  },
}));
