import React, { useEffect, useState } from 'react';
import { Eye, EyeOff, KeyRound, RefreshCw } from 'lucide-react';
import { useMerchantStore } from '../stores/useMerchantStore';
import { Button } from '../components/shared/Button';
import { VendorOnboardingForm } from '../components/merchants/VendorOnboardingForm';
import { DeviceVendorBinder } from '../components/merchants/DeviceVendorBinder';
import { VendorLedgerTable } from '../components/merchants/VendorLedgerTable';

export const MerchantsKycPage: React.FC = () => {
  const adminKey = useMerchantStore((s) => s.adminKey);
  const setAdminKey = useMerchantStore((s) => s.setAdminKey);
  const loadVendors = useMerchantStore((s) => s.loadVendors);
  const isLoading = useMerchantStore((s) => s.isLoading);
  const error = useMerchantStore((s) => s.error);

  const [showKey, setShowKey] = useState(false);

  useEffect(() => {
    if (useMerchantStore.getState().adminKey.trim()) {
      void loadVendors();
    }
  }, [loadVendors]);

  const handleLoadClick = (e: React.FormEvent) => {
    e.preventDefault();
    void loadVendors();
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
      {/* Admin API Key Credential Bar */}
      <form
        onSubmit={handleLoadClick}
        className="card"
        style={{
          padding: '16px 20px',
          display: 'flex',
          alignItems: 'flex-end',
          gap: '12px',
          flexWrap: 'wrap',
        }}
      >
        <div style={{ flex: '1 1 280px' }}>
          <label
            className="custom-select-label"
            htmlFor="nms-admin-key"
            style={{ display: 'flex', alignItems: 'center', gap: '6px' }}
          >
            <KeyRound size={13} color="var(--accent-primary)" />
            <span>CENTRAL NMS ADMIN API KEY (SESSION STORAGE)</span>
          </label>
          <div style={{ display: 'flex', gap: '8px' }}>
            <input
              id="nms-admin-key"
              type={showKey ? 'text' : 'password'}
              className="input-field"
              value={adminKey}
              onChange={(e) => setAdminKey(e.target.value)}
              placeholder="Enter x-admin-key secret..."
              autoComplete="off"
            />
            <Button
              type="button"
              variant="ghost"
              onClick={() => setShowKey((prev) => !prev)}
              aria-label={showKey ? 'Hide admin key' : 'Show admin key'}
              style={{ padding: '8px 10px' }}
            >
              {showKey ? <EyeOff size={15} /> : <Eye size={15} />}
            </Button>
          </div>
        </div>

        <Button
          type="submit"
          variant="mechanical"
          disabled={!adminKey.trim()}
          isLoading={isLoading}
          leftIcon={<RefreshCw size={13} />}
        >
          LOAD MERCHANTS
        </Button>
      </form>

      {error && (
        <div
          style={{
            padding: '12px 16px',
            backgroundColor: 'rgba(255, 68, 68, 0.1)',
            border: '1px solid var(--status-error)',
            borderRadius: '2px',
            fontFamily: 'var(--font-mono)',
            fontSize: '12px',
            color: 'var(--status-error)',
          }}
        >
          <strong>MERCHANT API ERROR:</strong> {error}
        </div>
      )}

      {/* Split Action Forms */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(360px, 1fr))',
          gap: '20px',
          alignItems: 'start',
        }}
      >
        <VendorOnboardingForm />
        <DeviceVendorBinder />
      </div>

      {/* Sub-Merchant Ledger */}
      <VendorLedgerTable />
    </div>
  );
};
