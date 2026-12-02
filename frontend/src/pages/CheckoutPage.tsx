import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { ArrowLeft, CheckCircle2, Receipt } from 'lucide-react';
import { CheckoutLayout } from '../layouts/CheckoutLayout';
import { CashfreeUpiTerminal } from '../components/checkout/CashfreeUpiTerminal';
import { RazorpayTerminal } from '../components/checkout/RazorpayTerminal';
import { Button } from '../components/shared/Button';
import { EmptyState } from '../components/shared/EmptyState';
import { LoadingScreen } from '../components/shared/LoadingScreen';
import { buildKioskReturnUrl, nmsApi } from '../services/nmsApi';
import type { CheckoutSessionData } from '../types';

export function CheckoutPage() {
  const { orderId = '' } = useParams<{ orderId: string }>();
  const [session, setSession] = useState<CheckoutSessionData | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [notFoundMessage, setNotFoundMessage] = useState<string | null>(null);

  const [prevOrderId, setPrevOrderId] = useState(orderId);
  if (prevOrderId !== orderId) {
    setPrevOrderId(orderId);
    setSession(null);
    setNotFoundMessage(null);
    setIsLoading(true);
  }

  useEffect(() => {
    const trimmed = orderId.trim();
    if (!trimmed) {
      return;
    }

    let cancelled = false;
    nmsApi
      .getCheckoutSession(trimmed)
      .then((data) => {
        if (!cancelled) {
          setSession(data);
          setNotFoundMessage(null);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setNotFoundMessage(err instanceof Error ? err.message : `Order "${trimmed}" does not exist.`);
        }
      })
      .finally(() => {
        if (!cancelled) {
          setIsLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [orderId]);

  if (isLoading && orderId.trim()) {
    return (
      <CheckoutLayout shopName={session?.shopName} isTestMode={session?.isTestMode}>
        <div className="checkout-slip-container" style={{ display: 'flex', justifyContent: 'center', minHeight: '360px' }}>
          <LoadingScreen message="Initializing Secure UPI Terminal..." />
        </div>
      </CheckoutLayout>
    );
  }

  if (!orderId.trim() || notFoundMessage || !session) {
    return (
      <CheckoutLayout shopName="PrintPulse">
        <div className="checkout-slip-container">
          <EmptyState
            iconType="unlinked-cable"
            title="Order Not Found"
            description={notFoundMessage || 'Invalid or unknown checkout session reference.'}
          />
        </div>
      </CheckoutLayout>
    );
  }

  const cancelHref = session.returnOrigin
    ? buildKioskReturnUrl(session.returnOrigin, session.orderId, 'cancelled')
    : null;

  return (
    <CheckoutLayout shopName={session.shopName || 'PrintPulse'} isTestMode={session.isTestMode}>
      <div className="checkout-slip-container">
        <div className="card paper-sheet checkout-slip-card">
          <div className="tear-line" style={{ marginTop: 0, marginBottom: '16px' }} />

          {/* Header & Primary INR Amount */}
          <div className="checkout-slip-header">
            <div className="checkout-slip-title-row">
              <Receipt size={20} color="var(--accent-primary)" />
              <span>[PAYMENT_CHECKOUT_SLIP]</span>
            </div>
            <div className="checkout-amount">₹{session.amountInr}</div>
          </div>

          {/* Crisp Single-Line Metadata Slip */}
          <div className="checkout-meta-list">
            <div className="checkout-meta-row">
              <span className="checkout-meta-label">ORDER REF</span>
              <span className="checkout-meta-value" title={session.orderId}>
                {session.orderId}
              </span>
            </div>

            <div className="checkout-meta-row">
              <span className="checkout-meta-label">SERVICE</span>
              <span className="checkout-meta-value">
                {session.tokenDisplay} ({session.currency})
              </span>
            </div>

            <div className="checkout-meta-row">
              <span className="checkout-meta-label">KIOSK NODE</span>
              <span className="checkout-meta-value">{session.deviceId}</span>
            </div>
          </div>

          {/* Completed State vs Gateway Payment Terminal */}
          {session.status === 'paid' ? (
            <div className="checkout-paid-panel">
              <CheckCircle2 size={38} color="var(--status-idle)" />
              <div style={{ fontFamily: 'var(--font-mono)', fontWeight: 700, fontSize: '1rem' }}>
                PAYMENT COMPLETED
              </div>
              <p style={{ margin: 0, fontSize: '0.875rem', color: 'var(--text-secondary)', textAlign: 'center' }}>
                ₹{session.amountInr} received. Your print job has been queued at kiosk{' '}
                <strong style={{ color: 'var(--text-primary)' }}>{session.deviceId}</strong>.
              </p>
              {session.returnOrigin && (
                <Button
                  type="button"
                  variant="primary"
                  leftIcon={<ArrowLeft size={15} />}
                  onClick={() => window.location.replace(buildKioskReturnUrl(session.returnOrigin!, session.orderId, 'paid'))}
                  style={{ width: '100%', minHeight: '48px', marginTop: '8px' }}
                >
                  RETURN TO KIOSK QUEUE
                </Button>
              )}
            </div>
          ) : session.gateway === 'cashfree' && session.paymentSessionId ? (
            <CashfreeUpiTerminal
              orderId={session.orderId}
              paymentSessionId={session.paymentSessionId}
              amountInr={session.amountInr}
              isTestMode={session.isTestMode}
              returnOrigin={session.returnOrigin}
            />
          ) : session.gateway === 'razorpay' && session.razorpayKeyId ? (
            <RazorpayTerminal
              orderId={session.orderId}
              razorpayKeyId={session.razorpayKeyId}
              amountPaise={session.amountPaise}
              amountInr={session.amountInr}
              currency={session.currency}
              tokenDisplay={session.tokenDisplay}
              returnOrigin={session.returnOrigin}
            />
          ) : (
            <EmptyState
              iconType="gear-jam"
              title="Gateway Session Unavailable"
              description="The active payment gateway did not return a checkout session for this order."
            />
          )}

          {cancelHref && session.status !== 'paid' && (
            <Button
              type="button"
              variant="ghost"
              leftIcon={<ArrowLeft size={15} />}
              onClick={() => {
                window.location.href = cancelHref;
              }}
              style={{ width: '100%', marginTop: '14px', minHeight: '46px' }}
            >
              CANCEL &amp; RETURN TO KIOSK
            </Button>
          )}
        </div>
      </div>
    </CheckoutLayout>
  );
}
