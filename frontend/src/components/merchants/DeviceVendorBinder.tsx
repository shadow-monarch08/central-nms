import React, { useMemo, useState } from 'react';
import { Link2 } from 'lucide-react';
import { useFleetStore } from '../../stores/useFleetStore';
import { useMerchantStore } from '../../stores/useMerchantStore';
import { Button } from '../shared/Button';
import { CustomSelect } from '../shared/CustomSelect';
import { formatCommissionRate } from '../../utils/formatters';

export const DeviceVendorBinder: React.FC = () => {
  const devices = useFleetStore((s) => s.devices);
  const loadFleet = useFleetStore((s) => s.loadData);
  const vendors = useMerchantStore((s) => s.vendors);
  const bindDeviceVendor = useMerchantStore((s) => s.bindDeviceVendor);
  const bindingDeviceId = useMerchantStore((s) => s.bindingDeviceId);

  const [selectedDeviceId, setSelectedDeviceId] = useState('');
  const [selectedVendorId, setSelectedVendorId] = useState('');
  const [commissionOverridePct, setCommissionOverridePct] = useState('');

  const deviceOptions = useMemo(
    () =>
      devices.map((d) => ({
        value: d.device_id,
        label: `${d.shop_name} (${d.device_id})${d.sub_merchant_id ? ` · ${d.sub_merchant_id}` : ''}`,
      })),
    [devices]
  );

  const vendorOptions = useMemo(
    () =>
      vendors.map((v) => ({
        value: v.vendor_id,
        label: `${v.name} (${v.vendor_id}) · ${v.kyc_status}`,
      })),
    [vendors]
  );

  const effectiveDeviceId = selectedDeviceId || deviceOptions[0]?.value || '';
  const effectiveVendorId = selectedVendorId || vendorOptions[0]?.value || '';
  const activeDevice = devices.find((d) => d.device_id === effectiveDeviceId);

  const handleBind = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!effectiveDeviceId || !effectiveVendorId) return;

    const trimmedPct = commissionOverridePct.trim();
    const overrideRate = trimmedPct !== '' ? Number(trimmedPct) / 100 : undefined;
    if (overrideRate !== undefined && (!Number.isFinite(overrideRate) || overrideRate < 0 || overrideRate > 1)) {
      return;
    }

    const ok = await bindDeviceVendor(effectiveDeviceId, effectiveVendorId, overrideRate);
    if (ok) {
      setCommissionOverridePct('');
      await loadFleet(true);
    }
  };

  return (
    <section className="card">
      <h3 style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
        <Link2 size={16} color="var(--accent-primary)" />
        <span>BIND KIOSK TO SUB-MERCHANT</span>
      </h3>

      <form onSubmit={handleBind} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
        {deviceOptions.length > 0 ? (
          <CustomSelect
            label="Target Kiosk Device"
            options={deviceOptions}
            value={effectiveDeviceId}
            onChange={setSelectedDeviceId}
          />
        ) : (
          <div style={{ fontFamily: 'var(--font-mono)', fontSize: '12px', color: 'var(--text-muted)' }}>
            NO REGISTERED DEVICES AVAILABLE TO BIND
          </div>
        )}

        {vendorOptions.length > 0 ? (
          <CustomSelect
            label="Destination Easy Split Vendor"
            options={vendorOptions}
            value={effectiveVendorId}
            onChange={setSelectedVendorId}
          />
        ) : (
          <div style={{ fontFamily: 'var(--font-mono)', fontSize: '12px', color: 'var(--text-muted)' }}>
            LOAD OR CREATE A VENDOR PROFILE FIRST
          </div>
        )}

        <div>
          <label className="custom-select-label" htmlFor="bind-commission-override">
            Commission Override % (Optional — defaults to vendor rate)
          </label>
          <input
            id="bind-commission-override"
            type="number"
            min="0"
            max="100"
            step="0.1"
            className="input-field"
            value={commissionOverridePct}
            onChange={(e) => setCommissionOverridePct(e.target.value)}
            placeholder="Leave blank to inherit vendor rate"
          />
        </div>

        {activeDevice && (
          <div
            style={{
              padding: '10px 12px',
              backgroundColor: 'var(--bg-surface-alt)',
              border: '1px dashed var(--border-default)',
              borderRadius: '2px',
              fontFamily: 'var(--font-mono)',
              fontSize: '11px',
              color: 'var(--text-secondary)',
              display: 'flex',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: '8px',
            }}
          >
            <span>CURRENT VENDOR: {activeDevice.sub_merchant_id || 'UNBOUND'}</span>
            <span>SPLIT RATE: {formatCommissionRate(activeDevice.commission_rate)}</span>
          </div>
        )}

        <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '4px' }}>
          <Button
            type="submit"
            variant="mechanical"
            disabled={!effectiveDeviceId || !effectiveVendorId}
            isLoading={Boolean(bindingDeviceId && bindingDeviceId === effectiveDeviceId)}
          >
            BIND KIOSK SPLIT
          </Button>
        </div>
      </form>
    </section>
  );
};
