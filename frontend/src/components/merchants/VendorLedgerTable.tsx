import React from 'react';
import { RefreshCw } from 'lucide-react';
import { useMerchantStore } from '../../stores/useMerchantStore';
import { Button } from '../shared/Button';
import { EmptyState } from '../shared/EmptyState';
import { PaperTable } from '../shared/PaperTable';
import { formatCommissionRate } from '../../utils/formatters';
import type { VendorKycStatus, VendorRecord } from '../../types';

function kycBadgeClass(status: VendorKycStatus): string {
  switch (status) {
    case 'VERIFIED':
      return 'badge badge-idle';
    case 'ACTION_REQUIRED':
    case 'REJECTED':
      return 'badge badge-error';
    default:
      return 'badge badge-busy';
  }
}

export const VendorLedgerTable: React.FC = () => {
  const vendors = useMerchantStore((s) => s.vendors);
  const isLoading = useMerchantStore((s) => s.isLoading);
  const adminKey = useMerchantStore((s) => s.adminKey);
  const syncingVendorId = useMerchantStore((s) => s.syncingVendorId);
  const syncVendor = useMerchantStore((s) => s.syncVendor);

  if (!adminKey.trim()) {
    return (
      <EmptyState
        iconType="gear-jam"
        title="Admin Key Required"
        description="Enter your Central NMS Admin API key above to unlock the sub-merchant KYC & settlement ledger."
      />
    );
  }

  if (!isLoading && vendors.length === 0) {
    return (
      <EmptyState
        iconType="empty-paper"
        title="No Sub-Merchants Registered"
        description="Create your first Easy Split vendor profile using the onboarding panel above."
      />
    );
  }

  return (
    <section className="card" style={{ padding: 0, overflow: 'hidden' }}>
      <div
        style={{
          padding: '16px 20px',
          borderBottom: '1px solid var(--border-default)',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
        }}
      >
        <span style={{ fontFamily: 'var(--font-mono)', fontSize: '12px', fontWeight: 700, color: 'var(--text-primary)' }}>
          SUB-MERCHANT SETTLEMENT LEDGER ({vendors.length})
        </span>
        {isLoading && (
          <span style={{ fontFamily: 'var(--font-mono)', fontSize: '11px', color: 'var(--text-muted)' }}>
            SYNCING LEDGER...
          </span>
        )}
      </div>

      <PaperTable<VendorRecord>
        data={vendors}
        itemsPerPage={10}
        showPageSizeSelector
        pagination={vendors.length > 10}
        renderData={(rows) => (
          <div className="table-wrapper">
            <table className="table">
              <thead>
                <tr>
                  <th>VENDOR ID &amp; NAME</th>
                  <th>TYPE</th>
                  <th>BANK &amp; PAN</th>
                  <th>COMMISSION</th>
                  <th>KYC STATUS</th>
                  <th style={{ textAlign: 'right' }}>ACTION</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((v) => (
                  <tr key={v.vendor_id}>
                    <td>
                      <div style={{ fontWeight: 600, color: 'var(--text-primary)' }}>{v.name}</div>
                      <div className="data-mono" style={{ fontSize: '11px' }}>
                        {v.vendor_id}
                      </div>
                      <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                        {v.email} · {v.phone}
                      </div>
                    </td>
                    <td>
                      <div className="data-mono" style={{ fontSize: '12px', color: 'var(--text-primary)' }}>
                        {v.account_type}
                      </div>
                      {v.business_type && (
                        <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>{v.business_type}</div>
                      )}
                    </td>
                    <td>
                      <div style={{ fontFamily: 'var(--font-mono)', fontSize: '12px', color: 'var(--text-secondary)' }}>
                        A/C •••• {v.bank_last4 || '----'} · {v.bank_ifsc || 'N/A'}
                      </div>
                      <div style={{ fontFamily: 'var(--font-mono)', fontSize: '11px', color: 'var(--text-muted)' }}>
                        PAN: {v.pan_masked || 'UNSPECIFIED'}
                      </div>
                    </td>
                    <td>
                      <span className="data-mono" style={{ fontSize: '13px', fontWeight: 600 }}>
                        {formatCommissionRate(v.commission_rate)}
                      </span>
                    </td>
                    <td>
                      <span className={kycBadgeClass(v.kyc_status)}>{v.kyc_status}</span>
                      <div style={{ fontFamily: 'var(--font-mono)', fontSize: '10px', color: 'var(--text-muted)', marginTop: '4px' }}>
                        CF: {v.cashfree_status}
                      </div>
                    </td>
                    <td style={{ textAlign: 'right' }}>
                      <Button
                        variant="ghost"
                        onClick={() => syncVendor(v.vendor_id)}
                        isLoading={syncingVendorId === v.vendor_id}
                        leftIcon={<RefreshCw size={12} />}
                        style={{ padding: '6px 10px', fontSize: '11px' }}
                      >
                        SYNC KYC
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      />
    </section>
  );
};
