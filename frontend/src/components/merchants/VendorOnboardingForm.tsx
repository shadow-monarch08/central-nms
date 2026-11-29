import React, { useState } from 'react';
import { ShieldCheck } from 'lucide-react';
import { useMerchantStore } from '../../stores/useMerchantStore';
import { Button } from '../shared/Button';
import { CustomSelect } from '../shared/CustomSelect';
import type { VendorAccountType, VendorCreatePayload } from '../../types';

const ACCOUNT_TYPE_OPTIONS: { value: VendorAccountType; label: string }[] = [
  { value: 'INDIVIDUAL', label: 'INDIVIDUAL (PAN + UIDAI)' },
  { value: 'PROPRIETORSHIP', label: 'PROPRIETORSHIP (PAN + GST)' },
  { value: 'BUSINESS', label: 'BUSINESS / PVT LTD (PAN + GST + CIN)' },
];

export const VendorOnboardingForm: React.FC = () => {
  const createVendor = useMerchantStore((s) => s.createVendor);
  const isSubmitting = useMerchantStore((s) => s.isSubmitting);

  const [vendorId, setVendorId] = useState('');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [accountType, setAccountType] = useState<VendorAccountType>('INDIVIDUAL');
  const [businessType, setBusinessType] = useState('Printing Services');
  const [commissionPct, setCommissionPct] = useState('5');
  const [accountHolder, setAccountHolder] = useState('');
  const [accountNumber, setAccountNumber] = useState('');
  const [ifsc, setIfsc] = useState('');
  const [pan, setPan] = useState('');
  const [uidai, setUidai] = useState('');
  const [gst, setGst] = useState('');
  const [cin, setCin] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (!name.trim() || !email.trim() || !phone.trim() || !accountHolder.trim() || !accountNumber.trim() || !ifsc.trim()) {
      setFormError('Fill in all required merchant, contact, and bank settlement fields.');
      return;
    }

    const parsedPct = Number(commissionPct);
    if (!Number.isFinite(parsedPct) || parsedPct < 0 || parsedPct > 100) {
      setFormError('Commission rate must be a percentage between 0 and 100.');
      return;
    }

    const payload: VendorCreatePayload = {
      vendorId: vendorId.trim() || undefined,
      name: name.trim(),
      email: email.trim(),
      phone: phone.trim(),
      accountType,
      businessType: businessType.trim() || undefined,
      commissionRate: parsedPct / 100,
      bank: {
        accountHolder: accountHolder.trim(),
        accountNumber: accountNumber.trim(),
        ifsc: ifsc.trim().toUpperCase(),
      },
      kycDetails: {
        pan: pan.trim().toUpperCase() || undefined,
        uidai: accountType === 'INDIVIDUAL' ? uidai.trim() || undefined : undefined,
        gst: accountType !== 'INDIVIDUAL' ? gst.trim().toUpperCase() || undefined : undefined,
        cin: accountType === 'BUSINESS' ? cin.trim().toUpperCase() || undefined : undefined,
      },
    };

    const created = await createVendor(payload);
    if (created) {
      setVendorId('');
      setName('');
      setEmail('');
      setPhone('');
      setAccountHolder('');
      setAccountNumber('');
      setIfsc('');
      setPan('');
      setUidai('');
      setGst('');
      setCin('');
    }
  };

  return (
    <section className="card">
      <h3 style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
        <ShieldCheck size={16} color="var(--accent-primary)" />
        <span>ONBOARD EASY SPLIT SUB-MERCHANT</span>
      </h3>

      <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
        {formError && (
          <div
            style={{
              padding: '10px 12px',
              backgroundColor: 'rgba(255, 68, 68, 0.1)',
              border: '1px solid var(--status-error)',
              borderRadius: '2px',
              fontFamily: 'var(--font-mono)',
              fontSize: '12px',
              color: 'var(--status-error)',
            }}
          >
            {formError}
          </div>
        )}

        <CustomSelect
          label="Account Type"
          options={ACCOUNT_TYPE_OPTIONS}
          value={accountType}
          onChange={(val) => setAccountType(val as VendorAccountType)}
        />

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '12px' }}>
          <div>
            <label className="custom-select-label" htmlFor="vendor-name">
              Merchant / Shop Legal Name *
            </label>
            <input
              id="vendor-name"
              type="text"
              className="input-field"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Campus Copy Center"
              required
            />
          </div>

          <div>
            <label className="custom-select-label" htmlFor="vendor-id">
              Custom Vendor ID (Optional)
            </label>
            <input
              id="vendor-id"
              type="text"
              className="input-field"
              value={vendorId}
              onChange={(e) => setVendorId(e.target.value)}
              placeholder="vendor_campus_01"
            />
          </div>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '12px' }}>
          <div>
            <label className="custom-select-label" htmlFor="vendor-email">
              Contact Email *
            </label>
            <input
              id="vendor-email"
              type="email"
              className="input-field"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="owner@shop.in"
              required
            />
          </div>

          <div>
            <label className="custom-select-label" htmlFor="vendor-phone">
              Phone (10-digit) *
            </label>
            <input
              id="vendor-phone"
              type="tel"
              className="input-field"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="9876543210"
              required
            />
          </div>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '12px' }}>
          <div>
            <label className="custom-select-label" htmlFor="vendor-business-type">
              Business Category
            </label>
            <input
              id="vendor-business-type"
              type="text"
              className="input-field"
              value={businessType}
              onChange={(e) => setBusinessType(e.target.value)}
              placeholder="Printing Services"
            />
          </div>

          <div>
            <label className="custom-select-label" htmlFor="vendor-commission">
              Platform Commission (%)
            </label>
            <input
              id="vendor-commission"
              type="number"
              min="0"
              max="100"
              step="0.1"
              className="input-field"
              value={commissionPct}
              onChange={(e) => setCommissionPct(e.target.value)}
            />
          </div>
        </div>

        <div className="tear-line" />

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '12px' }}>
          <div>
            <label className="custom-select-label" htmlFor="bank-holder">
              Bank Account Holder *
            </label>
            <input
              id="bank-holder"
              type="text"
              className="input-field"
              value={accountHolder}
              onChange={(e) => setAccountHolder(e.target.value)}
              placeholder="Ramesh Kumar"
              required
            />
          </div>

          <div>
            <label className="custom-select-label" htmlFor="bank-account">
              Account Number *
            </label>
            <input
              id="bank-account"
              type="text"
              className="input-field"
              value={accountNumber}
              onChange={(e) => setAccountNumber(e.target.value)}
              placeholder="123456789012"
              required
            />
          </div>

          <div>
            <label className="custom-select-label" htmlFor="bank-ifsc">
              IFSC Code *
            </label>
            <input
              id="bank-ifsc"
              type="text"
              className="input-field"
              value={ifsc}
              onChange={(e) => setIfsc(e.target.value)}
              placeholder="HDFC0001234"
              required
            />
          </div>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: '12px' }}>
          <div>
            <label className="custom-select-label" htmlFor="kyc-pan">
              PAN Number
            </label>
            <input
              id="kyc-pan"
              type="text"
              className="input-field"
              value={pan}
              onChange={(e) => setPan(e.target.value)}
              placeholder="ABCDE1234F"
            />
          </div>

          {accountType === 'INDIVIDUAL' ? (
            <div>
              <label className="custom-select-label" htmlFor="kyc-uidai">
                UIDAI (Aadhaar 12 digits)
              </label>
              <input
                id="kyc-uidai"
                type="text"
                className="input-field"
                value={uidai}
                onChange={(e) => setUidai(e.target.value)}
                placeholder="123412341234"
              />
            </div>
          ) : (
            <div>
              <label className="custom-select-label" htmlFor="kyc-gst">
                GSTIN
              </label>
              <input
                id="kyc-gst"
                type="text"
                className="input-field"
                value={gst}
                onChange={(e) => setGst(e.target.value)}
                placeholder="29ABCDE1234F1Z5"
              />
            </div>
          )}

          {accountType === 'BUSINESS' && (
            <div>
              <label className="custom-select-label" htmlFor="kyc-cin">
                CIN (Corporate ID)
              </label>
              <input
                id="kyc-cin"
                type="text"
                className="input-field"
                value={cin}
                onChange={(e) => setCin(e.target.value)}
                placeholder="U74999KA2026PTC000001"
              />
            </div>
          )}
        </div>

        <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '6px' }}>
          <Button type="submit" variant="primary" isLoading={isSubmitting}>
            CREATE VENDOR PROFILE
          </Button>
        </div>
      </form>
    </section>
  );
};
