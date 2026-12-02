import { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, CreditCard } from 'lucide-react';
import { toast } from '../../context/ToastContext';
import { buildKioskReturnUrl } from '../../services/nmsApi';
import { Button } from '../shared/Button';

const RAZORPAY_SDK_URL = 'https://checkout.razorpay.com/v1/checkout.js';

declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => {
      open: () => void;
      on: (event: string, cb: (resp: any) => void) => void;
    };
  }
}

function loadRazorpaySdk(): Promise<void> {
  if (typeof window.Razorpay === 'function') return Promise.resolve();
  return new Promise((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(`script[src="${RAZORPAY_SDK_URL}"]`);
    if (existing) {
      existing.addEventListener('load', () => resolve(), { once: true });
      existing.addEventListener('error', () => reject(new Error('Failed to load Razorpay Checkout SDK')), { once: true });
      return;
    }
    const script = document.createElement('script');
    script.src = RAZORPAY_SDK_URL;
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error('Unable to load Razorpay SDK.'));
    document.head.appendChild(script);
  });
}

interface RazorpayTerminalProps {
  orderId: string;
  razorpayKeyId: string;
  amountPaise: number;
  amountInr: string;
  currency: string;
  tokenDisplay: string;
  returnOrigin?: string | null;
}

export function RazorpayTerminal({
  orderId,
  razorpayKeyId,
  amountPaise,
  amountInr,
  currency,
  tokenDisplay,
  returnOrigin,
}: RazorpayTerminalProps) {
  const [sdkReady, setSdkReady] = useState(false);
  const [statusNotice, setStatusNotice] = useState<{ kind: 'success' | 'error'; message: string } | null>(null);

  useEffect(() => {
    let cancelled = false;
    loadRazorpaySdk()
      .then(() => {
        if (!cancelled) setSdkReady(true);
      })
      .catch((err) => {
        if (!cancelled) {
          setStatusNotice({
            kind: 'error',
            message: err instanceof Error ? err.message : 'Unable to load Razorpay SDK.',
          });
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const openCheckout = useCallback(() => {
    if (!window.Razorpay) return;
    setStatusNotice(null);

    const rzp = new window.Razorpay({
      key: razorpayKeyId,
      amount: amountPaise,
      currency: currency || 'INR',
      name: 'PrintPulse Kiosk',
      description: `${tokenDisplay} — Print Service`,
      order_id: orderId,
      theme: { color: '#FF5500' },
      handler: (response: { razorpay_payment_id?: string }) => {
        toast.success('Payment Authorized', response.razorpay_payment_id || orderId);
        setStatusNotice({
          kind: 'success',
          message: 'Payment authorized! Returning to kiosk print queue...',
        });
        if (returnOrigin) {
          window.setTimeout(() => {
            window.location.replace(buildKioskReturnUrl(returnOrigin, orderId, 'paid'));
          }, 400);
        }
      },
      modal: {
        ondismiss: () => {
          setStatusNotice({
            kind: 'error',
            message: 'Checkout dismissed. Tap Pay below to retry.',
          });
        },
      },
    });

    rzp.on('payment.failed', (resp: { error?: { description?: string } }) => {
      setStatusNotice({
        kind: 'error',
        message: resp?.error?.description || 'Payment declined by gateway.',
      });
    });

    rzp.open();
  }, [razorpayKeyId, amountPaise, currency, tokenDisplay, orderId, returnOrigin]);

  return (
    <div className="checkout-terminal">
      <div className="checkout-method-stage" style={{ minHeight: '140px' }}>
        <Button
          type="button"
          variant="primary"
          disabled={!sdkReady}
          leftIcon={<CreditCard size={16} />}
          onClick={openCheckout}
          style={{ width: '100%', minHeight: '50px' }}
        >
          PAY ₹{amountInr} VIA RAZORPAY
        </Button>
      </div>

      {statusNotice && (
        <div className={`checkout-status-banner checkout-status-banner--${statusNotice.kind}`} role="status">
          {statusNotice.kind === 'success' ? <CheckCircle2 size={15} /> : <AlertTriangle size={15} />}
          <span>{statusNotice.message}</span>
        </div>
      )}
    </div>
  );
}
