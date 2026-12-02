import { useNavigate } from 'react-router-dom';
import { ArrowLeft, FileText, Mail, RefreshCw, ShieldCheck } from 'lucide-react';
import { CheckoutLayout } from '../layouts/CheckoutLayout';
import { Button } from '../components/shared/Button';

export type LegalDocKind = 'terms' | 'refunds' | 'privacy' | 'contact';

const LEGAL_COPY: Record<
  LegalDocKind,
  { heading: string; subtitle: string; body: string; detail: string }
> = {
  terms: {
    heading: 'TERMS & CONDITIONS',
    subtitle: 'SELF-SERVICE PRINT KIOSK AGREEMENT',
    body: 'Self-service document printing billed in Indian Rupees (INR) per page, color mode, and duplex selection prior to checkout.',
    detail: 'Printing begins immediately upon verified digital payment authorization. Orders are bound to the selected kiosk node.',
  },
  refunds: {
    heading: 'REFUND & CANCELLATION POLICY',
    subtitle: 'ESCROW & HARDWARE FAULT PROTECTION',
    body: 'Completed digital orders cannot be cancelled once rasterized and dispatched to printer hardware.',
    detail:
      'If a printer hardware jam or out-of-paper fault interrupts a paid print job, customers receive a 4-digit counter resolution code or an automatic digital refund to the original UPI source within 5–7 business days.',
  },
  privacy: {
    heading: 'PRIVACY POLICY',
    subtitle: 'EPHEMERAL FILE PROCESSING',
    body: 'Uploaded documents are processed temporarily at the local print kiosk and automatically purged after completion or refund settlement.',
    detail:
      'Payment processing is handled securely via Cashfree Payments / Razorpay. PrintPulse never stores UPI PINs or bank credentials.',
  },
  contact: {
    heading: 'CONTACT SUPPORT',
    subtitle: 'PRINTPULSE AUTOMATED KIOSK NETWORK (INDIA)',
    body: 'For payment settlement or print resolution support, contact support@printpulse.in with your Order Reference ID.',
    detail: 'Include your Kiosk Node ID and Order Reference visible on the payment slip or receipt screen.',
  },
};

export function LegalPage({ docType }: { docType: LegalDocKind }) {
  const navigate = useNavigate();
  const doc = LEGAL_COPY[docType];

  const Icon =
    docType === 'refunds'
      ? RefreshCw
      : docType === 'privacy'
      ? ShieldCheck
      : docType === 'contact'
      ? Mail
      : FileText;

  return (
    <CheckoutLayout shopName="PrintPulse">
      <div className="checkout-slip-container">
        <div className="card paper-sheet checkout-slip-card">
          <div className="tear-line" style={{ marginTop: 0, marginBottom: '16px' }} />

          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center', gap: '10px' }}>
            <Icon size={32} color="var(--accent-primary)" />
            <h2
              style={{
                margin: 0,
                fontFamily: 'var(--font-mono)',
                fontSize: '1.05rem',
                fontWeight: 700,
                letterSpacing: '0.06em',
              }}
            >
              [{doc.heading}]
            </h2>
            <div style={{ fontFamily: 'var(--font-mono)', fontSize: '0.72rem', color: 'var(--text-secondary)' }}>
              {doc.subtitle}
            </div>
          </div>

          <div style={{ margin: '18px 0', borderTop: '1px dashed var(--border-default)', paddingTop: '16px', display: 'flex', flexDirection: 'column', gap: '12px' }}>
            <p style={{ margin: 0, fontSize: '0.92rem', color: 'var(--text-primary)', lineHeight: 1.6 }}>{doc.body}</p>
            <p style={{ margin: 0, fontSize: '0.85rem', color: 'var(--text-secondary)', lineHeight: 1.6 }}>{doc.detail}</p>
          </div>

          <Button
            type="button"
            variant="ghost"
            leftIcon={<ArrowLeft size={15} />}
            onClick={() => navigate(-1)}
            style={{ width: '100%', minHeight: '44px' }}
          >
            GO BACK
          </Button>
        </div>
      </div>
    </CheckoutLayout>
  );
}
