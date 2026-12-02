import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  AtSign,
  CheckCircle2,
  ChevronRight,
  Clock,
  ExternalLink,
  Info,
  QrCode,
  RefreshCw,
  ShieldCheck,
  Smartphone,
} from 'lucide-react';
import { ENV } from '../../config/env';
import { useTheme } from '../../context/ThemeContext';
import { toast } from '../../context/ToastContext';
import { useVisibilityPolling } from '../../hooks/useVisibilityPolling';
import { buildKioskReturnUrl, nmsApi } from '../../services/nmsApi';
import { soundFx } from '../../utils/sound';
import { Button } from '../shared/Button';
import { SkeletonBox } from '../shared/SkeletonPrimitives';

type PaymentTab = 'apps' | 'qr' | 'collect';
type AppKey = 'gpay' | 'phonepe' | 'paytm';

interface CashfreeComponent {
  mount: (el: string | HTMLElement) => void;
  unmount?: () => void;
  update?: (opts: Record<string, unknown>) => void;
  on: (event: string, cb: (data?: any) => void) => void;
}

interface CashfreeInstance {
  create: (type: string, opts?: Record<string, unknown>) => CashfreeComponent;
  pay: (opts: { paymentMethod: CashfreeComponent; paymentSessionId: string }) => Promise<any>;
  checkout: (opts: { paymentSessionId: string; redirectTarget?: string }) => Promise<any>;
}

declare global {
  interface Window {
    Cashfree?: (opts: { mode: 'sandbox' | 'production' }) => CashfreeInstance;
  }
}

const CASHFREE_SDK_URL = 'https://sdk.cashfree.com/js/v3/cashfree.js';

const UPI_APPS: { key: AppKey; label: string }[] = [
  { key: 'gpay', label: 'Google Pay' },
  { key: 'phonepe', label: 'PhonePe' },
  { key: 'paytm', label: 'Paytm' },
];

let sdkLoadPromise: Promise<void> | null = null;

function loadCashfreeSdk(): Promise<void> {
  if (typeof window.Cashfree === 'function') {
    return Promise.resolve();
  }
  if (sdkLoadPromise) {
    return sdkLoadPromise;
  }

  sdkLoadPromise = new Promise((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(`script[src="${CASHFREE_SDK_URL}"]`);
    if (existing) {
      existing.addEventListener('load', () => resolve(), { once: true });
      existing.addEventListener('error', () => reject(new Error('Failed to load Cashfree SDK')), { once: true });
      return;
    }

    const script = document.createElement('script');
    script.src = CASHFREE_SDK_URL;
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => {
      sdkLoadPromise = null;
      reject(new Error('Unable to load Cashfree payment SDK. Verify internet connectivity.'));
    };
    document.head.appendChild(script);
  });

  return sdkLoadPromise;
}

interface CashfreeUpiTerminalProps {
  orderId: string;
  paymentSessionId: string;
  amountInr: string;
  isTestMode: boolean;
  returnOrigin?: string | null;
}

export function CashfreeUpiTerminal({
  orderId,
  paymentSessionId,
  amountInr,
  isTestMode,
  returnOrigin,
}: CashfreeUpiTerminalProps) {
  const { theme } = useTheme();
  const isMobileBrowser = useMemo(
    () => typeof navigator !== 'undefined' && /Android|iPhone|iPad|iPod/i.test(navigator.userAgent || ''),
    []
  );

  const [activeTab, setActiveTab] = useState<PaymentTab>(isMobileBrowser ? 'apps' : 'qr');
  const [sdkReady, setSdkReady] = useState(false);
  const [appsHidden, setAppsHidden] = useState(false);
  const [appReadyMap, setAppReadyMap] = useState<Record<AppKey, boolean>>({
    gpay: false,
    phonepe: false,
    paytm: false,
  });
  const [appHiddenMap, setAppHiddenMap] = useState<Record<AppKey, boolean>>({
    gpay: false,
    phonepe: false,
    paytm: false,
  });

  const [qrReady, setQrReady] = useState(false);
  const [qrSecondsLeft, setQrSecondsLeft] = useState(300);
  const [qrExpired, setQrExpired] = useState(false);
  const [qrAttempt, setQrAttempt] = useState(0);

  const [collectReady, setCollectReady] = useState(false);
  const [isPayingCollect, setIsPayingCollect] = useState(false);
  const [showStandardFallback, setShowStandardFallback] = useState(false);
  const [statusNotice, setStatusNotice] = useState<{ kind: 'info' | 'success' | 'error'; message: string } | null>(null);

  const cashfreeRef = useRef<CashfreeInstance | null>(null);
  const appCompRefs = useRef<Partial<Record<AppKey, CashfreeComponent>>>({});
  const appSlotRefs = useRef<Partial<Record<AppKey, HTMLDivElement | null>>>({});
  const qrSlotRef = useRef<HTMLDivElement | null>(null);
  const collectSlotRef = useRef<HTMLDivElement | null>(null);
  const collectCompRef = useRef<CashfreeComponent | null>(null);
  const qrMountedRef = useRef(false);
  const collectMountedRef = useRef(false);
  const redirectTriggeredRef = useRef(false);

  const paidRedirectUrl = useMemo(() => {
    if (returnOrigin) {
      return buildKioskReturnUrl(returnOrigin, orderId, 'paid');
    }
    return `/checkout/${encodeURIComponent(orderId)}?cf_return=true`;
  }, [orderId, returnOrigin]);

  const elementStyle = useMemo(
    () => ({
      base: {
        color: theme === 'dark' ? '#E6E8EA' : '#1C2024',
        backgroundColor: 'transparent',
        fontFamily: "'Space Grotesk', 'Inter', sans-serif",
        fontSize: '15px',
        fontWeight: '600',
        lineHeight: '1.25',
        padding: '0px 4px',
        boxSizing: 'border-box',
      },
      focus: {
        color: theme === 'dark' ? '#E6E8EA' : '#1C2024',
      },
      invalid: {
        color: theme === 'dark' ? '#FF4444' : '#DC2626',
      },
    }),
    [theme]
  );

  const collectStyle = useMemo(
    () => ({
      base: {
        color: theme === 'dark' ? '#E6E8EA' : '#1C2024',
        backgroundColor: theme === 'dark' ? '#1A1D20' : '#FDFBF7',
        border: `1px solid ${theme === 'dark' ? '#3A4047' : '#D2CBBE'}`,
        borderColor: theme === 'dark' ? '#3A4047' : '#D2CBBE',
        borderWidth: '1px',
        borderRadius: '2px',
        height: '46px',
        fontFamily: "'IBM Plex Mono', monospace",
        fontSize: '16px',
        lineHeight: '1.3',
        padding: '10px 12px',
        boxSizing: 'border-box',
      },
      focus: {
        color: theme === 'dark' ? '#E6E8EA' : '#1C2024',
        borderColor: theme === 'dark' ? '#FF5500' : '#D03B00',
      },
      invalid: {
        color: theme === 'dark' ? '#FF4444' : '#DC2626',
        borderColor: theme === 'dark' ? '#FF4444' : '#DC2626',
      },
    }),
    [theme]
  );

  const handlePaidConfirmed = useCallback(() => {
    if (redirectTriggeredRef.current) return;
    redirectTriggeredRef.current = true;
    soundFx.playSuccess();
    setStatusNotice({ kind: 'success', message: 'Payment authorized! Returning to kiosk print queue...' });
    toast.success('Payment Confirmed', 'Returning to your print job status.');
    window.setTimeout(() => {
      window.location.replace(paidRedirectUrl);
    }, 350);
  }, [paidRedirectUrl]);

  const checkOrderStatus = useCallback(async () => {
    if (redirectTriggeredRef.current) return;
    try {
      const data = await nmsApi.getCheckoutStatus(orderId);
      if (data.status === 'paid') {
        handlePaidConfirmed();
      }
    } catch {
      // Non-fatal background check; retry next interval
    }
  }, [orderId, handlePaidConfirmed]);

  useVisibilityPolling(checkOrderStatus, ENV.CHECKOUT_POLL_INTERVAL_MS);

  useEffect(() => {
    const onPageShow = (event: PageTransitionEvent) => {
      if (event.persisted) {
        void checkOrderStatus();
      }
    };
    window.addEventListener('pageshow', onPageShow);
    return () => window.removeEventListener('pageshow', onPageShow);
  }, [checkOrderStatus]);

  // Load SDK and mount UPI App buttons once
  useEffect(() => {
    let cancelled = false;

    loadCashfreeSdk()
      .then(() => {
        if (cancelled || !window.Cashfree) return;
        const cf = window.Cashfree({ mode: isTestMode ? 'sandbox' : 'production' });
        cashfreeRef.current = cf;
        setSdkReady(true);

        let failedCount = 0;

        UPI_APPS.forEach((appCfg) => {
          const slot = appSlotRefs.current[appCfg.key];
          if (!slot) return;
          slot.innerHTML = '';

          try {
            const comp = cf.create('upiApp', {
              values: {
                upiApp: appCfg.key,
                buttonText: appCfg.label,
                buttonIcon: true,
              },
              style: elementStyle,
              loader: false,
            });

            appCompRefs.current[appCfg.key] = comp;

            comp.on('ready', () => {
              if (!cancelled) {
                setAppReadyMap((prev) => ({ ...prev, [appCfg.key]: true }));
              }
            });

            comp.on('loaderror', () => {
              if (cancelled) return;
              failedCount += 1;
              setAppHiddenMap((prev) => ({ ...prev, [appCfg.key]: true }));
              if (failedCount >= UPI_APPS.length) {
                setAppsHidden(true);
                setActiveTab((prev) => (prev === 'apps' ? 'qr' : prev));
              }
            });

            comp.on('click', () => {
              soundFx.playClick();
              setStatusNotice({ kind: 'info', message: `Opening ${appCfg.label} — approve payment and return here...` });
              cf.pay({ paymentMethod: comp, paymentSessionId })
                .then((result) => {
                  if (result?.error) {
                    setStatusNotice({
                      kind: 'error',
                      message: result.error.message || `Unable to launch ${appCfg.label}.`,
                    });
                    setShowStandardFallback(true);
                    return;
                  }
                  if (result?.paymentDetails) {
                    setStatusNotice({ kind: 'info', message: 'Verifying payment confirmation...' });
                    void checkOrderStatus();
                  }
                })
                .catch((err) => {
                  setStatusNotice({
                    kind: 'error',
                    message: err instanceof Error ? err.message : `Unable to open ${appCfg.label}.`,
                  });
                  setShowStandardFallback(true);
                });
            });

            comp.mount(slot);
          } catch {
            failedCount += 1;
            setAppHiddenMap((prev) => ({ ...prev, [appCfg.key]: true }));
          }
        });
      })
      .catch((err) => {
        if (!cancelled) {
          setStatusNotice({
            kind: 'error',
            message: err instanceof Error ? err.message : 'Unable to initialize Cashfree SDK.',
          });
        }
      });

    return () => {
      cancelled = true;
    };
    // Run once per session
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [paymentSessionId, isTestMode]);

  // Sync live theme updates into already-mounted Cashfree elements
  useEffect(() => {
    UPI_APPS.forEach(({ key }) => {
      try {
        appCompRefs.current[key]?.update?.({ style: elementStyle });
      } catch {
        // Ignore if element does not support runtime update
      }
    });
    try {
      collectCompRef.current?.update?.({ style: collectStyle });
    } catch {
      // Ignore if element does not support runtime update
    }
  }, [elementStyle, collectStyle]);

  // Mount QR lazily when SCAN QR tab activates or regenerates
  useEffect(() => {
    if (!sdkReady || activeTab !== 'qr' || !cashfreeRef.current || !qrSlotRef.current) return;
    if (qrMountedRef.current) return;

    qrMountedRef.current = true;
    const cf = cashfreeRef.current;
    const slot = qrSlotRef.current;
    slot.innerHTML = '';
    setQrReady(false);
    setQrExpired(false);
    setQrSecondsLeft(300);

    try {
      const upiQrComp = cf.create('upiQr', {
        values: { size: '200px' },
        loader: false,
      });

      upiQrComp.on('loaderror', () => {
        setQrReady(true);
        setShowStandardFallback(true);
      });

      upiQrComp.on('ready', () => {
        setQrReady(true);
        cf.pay({ paymentMethod: upiQrComp, paymentSessionId })
          .then((result) => {
            if (result?.error) {
              setStatusNotice({
                kind: 'error',
                message: result.error.message || 'Unable to generate UPI QR code.',
              });
              setShowStandardFallback(true);
              return;
            }
            if (result?.paymentDetails) {
              setStatusNotice({ kind: 'info', message: 'Verifying payment confirmation...' });
              void checkOrderStatus();
            }
          })
          .catch(() => {
            setShowStandardFallback(true);
          });
      });

      upiQrComp.mount(slot);
    } catch {
      setShowStandardFallback(true);
    }
  }, [sdkReady, activeTab, qrAttempt, paymentSessionId, checkOrderStatus]);

  // Countdown timer while QR is active and ready
  useEffect(() => {
    if (activeTab !== 'qr' || !qrReady || qrExpired) return;
    const timer = window.setInterval(() => {
      setQrSecondsLeft((prev) => {
        if (prev <= 1) {
          setQrExpired(true);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [activeTab, qrReady, qrExpired]);

  // Mount UPI Collect lazily when UPI ID tab activates
  useEffect(() => {
    if (!sdkReady || activeTab !== 'collect' || !cashfreeRef.current || !collectSlotRef.current) return;
    if (collectMountedRef.current) return;

    collectMountedRef.current = true;
    const cf = cashfreeRef.current;
    const slot = collectSlotRef.current;
    slot.innerHTML = '';

    try {
      const upiCollectComp = cf.create('upiCollect', {
        values: { placeholder: 'UPI ID (e.g. name@upi)' },
        style: collectStyle,
        loader: false,
      });
      collectCompRef.current = upiCollectComp;

      upiCollectComp.on('ready', () => setCollectReady(true));
      upiCollectComp.on('loaderror', () => {
        setCollectReady(true);
        setShowStandardFallback(true);
      });

      upiCollectComp.mount(slot);
    } catch {
      setShowStandardFallback(true);
    }
  }, [sdkReady, activeTab, collectStyle]);

  const handleTabChange = (tab: PaymentTab) => {
    soundFx.playClick();
    setActiveTab(tab);
  };

  const handleRegenerateQr = () => {
    qrMountedRef.current = false;
    setQrAttempt((prev) => prev + 1);
  };

  const handlePayWithCollect = async () => {
    if (!cashfreeRef.current || !collectCompRef.current) return;
    setIsPayingCollect(true);
    setStatusNotice({ kind: 'info', message: 'Sending UPI collect request to your app...' });

    try {
      const result = await cashfreeRef.current.pay({
        paymentMethod: collectCompRef.current,
        paymentSessionId,
      });
      if (result?.error) {
        setStatusNotice({
          kind: 'error',
          message: result.error.message || 'UPI collect request was declined.',
        });
        return;
      }
      if (result?.paymentDetails) {
        setStatusNotice({ kind: 'info', message: 'Verifying payment confirmation...' });
        await checkOrderStatus();
      }
    } catch (err) {
      setStatusNotice({
        kind: 'error',
        message: err instanceof Error ? err.message : 'Unable to process UPI collect payment.',
      });
    } finally {
      setIsPayingCollect(false);
    }
  };

  const handleStandardFallback = () => {
    if (!cashfreeRef.current) return;
    void cashfreeRef.current.checkout({
      paymentSessionId,
      redirectTarget: '_self',
    });
  };

  const qrTimerText = `${String(Math.floor(qrSecondsLeft / 60)).padStart(2, '0')}:${String(
    qrSecondsLeft % 60
  ).padStart(2, '0')}`;

  return (
    <div className="checkout-terminal">
      {/* Method Tabs */}
      <div className="checkout-tabs" role="tablist" aria-label="UPI Payment Method">
        {!appsHidden && (
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'apps'}
            className={`checkout-tab-btn ${activeTab === 'apps' ? 'active' : ''}`}
            onClick={() => handleTabChange('apps')}
          >
            <Smartphone size={14} />
            <span>UPI APPS</span>
          </button>
        )}

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'qr'}
          className={`checkout-tab-btn ${activeTab === 'qr' ? 'active' : ''}`}
          onClick={() => handleTabChange('qr')}
        >
          <QrCode size={14} />
          <span>SCAN QR</span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'collect'}
          className={`checkout-tab-btn ${activeTab === 'collect' ? 'active' : ''}`}
          onClick={() => handleTabChange('collect')}
        >
          <AtSign size={14} />
          <span>UPI ID</span>
        </button>
      </div>

      {/* Deterministic-Height Payment Method Workspace (Zero Tab Shift) */}
      <div className="checkout-method-stage">
        {/* Pane 1: UPI Apps */}
        <div style={{ display: activeTab === 'apps' && !appsHidden ? 'flex' : 'none', flexDirection: 'column', gap: '10px', width: '100%' }}>
          {UPI_APPS.map((appCfg) => (
            <div
              key={appCfg.key}
              className="checkout-app-btn"
              style={{ display: appHiddenMap[appCfg.key] ? 'none' : 'flex' }}
            >
              {!appReadyMap[appCfg.key] && (
                <div className="checkout-slot-skeleton">
                  <SkeletonBox width="100%" height="52px" borderRadius="2px" />
                </div>
              )}
              <div
                ref={(el) => {
                  appSlotRefs.current[appCfg.key] = el;
                }}
                className="checkout-app-slot"
                style={{ opacity: appReadyMap[appCfg.key] ? 1 : 0 }}
              />
              {appReadyMap[appCfg.key] && (
                <ChevronRight size={16} className="checkout-app-chevron" aria-hidden="true" />
              )}
            </div>
          ))}
        </div>

        {/* Pane 2: Scan QR */}
        <div style={{ display: activeTab === 'qr' ? 'flex' : 'none', flexDirection: 'column', alignItems: 'center', width: '100%' }}>
          <div className="checkout-qr-frame">
            <div
              ref={qrSlotRef}
              className="checkout-qr-slot"
              style={{ opacity: qrReady ? 1 : 0 }}
            />
            {!qrReady && (
              <div className="checkout-qr-skeleton">
                <SkeletonBox width="200px" height="200px" borderRadius="2px" />
              </div>
            )}
            {qrExpired && (
              <div className="checkout-qr-expired">
                <Clock size={24} color="var(--status-busy)" />
                <div style={{ fontFamily: 'var(--font-mono)', fontSize: '12px', fontWeight: 700 }}>
                  QR CODE EXPIRED
                </div>
                <Button type="button" variant="primary" onClick={handleRegenerateQr} leftIcon={<RefreshCw size={14} />}>
                  GENERATE NEW QR
                </Button>
              </div>
            )}
          </div>

          <div className="checkout-qr-timer">
            <Clock size={13} />
            <span>EXPIRES IN {qrTimerText} · AUTO-CONFIRMS ONCE PAID</span>
          </div>
        </div>

        {/* Pane 3: UPI ID Collect */}
        <div style={{ display: activeTab === 'collect' ? 'flex' : 'none', flexDirection: 'column', gap: '12px', width: '100%' }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', width: '100%' }}>
            <span
              className="stamped-label"
              style={{
                display: 'block',
                fontFamily: 'var(--font-mono)',
                fontSize: '11px',
                fontWeight: 600,
                textTransform: 'uppercase',
                letterSpacing: '0.08em',
                color: 'var(--text-secondary)',
              }}
            >
              ▪ ENTER UPI ID
            </span>
            <div className="checkout-collect-box">
              {!collectReady && (
                <div className="checkout-slot-skeleton">
                  <SkeletonBox width="100%" height="46px" borderRadius="2px" />
                </div>
              )}
              <div
                ref={collectSlotRef}
                className="checkout-collect-slot"
                style={{ opacity: collectReady ? 1 : 0 }}
              />
            </div>
          </div>

          <Button
            type="button"
            variant="primary"
            isLoading={isPayingCollect}
            disabled={!collectReady}
            leftIcon={<ShieldCheck size={16} />}
            onClick={() => void handlePayWithCollect()}
            style={{ width: '100%', minHeight: '50px' }}
          >
            PAY ₹{amountInr} VIA UPI ID
          </Button>
        </div>
      </div>

      {/* Fallback Standard Checkout */}
      {showStandardFallback && (
        <Button
          type="button"
          variant="mechanical"
          onClick={handleStandardFallback}
          leftIcon={<ExternalLink size={15} />}
          style={{ width: '100%', marginTop: '12px', minHeight: '46px' }}
        >
          OPEN STANDARD CASHFREE CHECKOUT
        </Button>
      )}

      {/* Status Notice */}
      {statusNotice && (
        <div className={`checkout-status-banner checkout-status-banner--${statusNotice.kind}`} role="status">
          {statusNotice.kind === 'success' && <CheckCircle2 size={15} />}
          {statusNotice.kind === 'error' && <AlertTriangle size={15} />}
          {statusNotice.kind === 'info' && <Info size={15} />}
          <span>{statusNotice.message}</span>
        </div>
      )}
    </div>
  );
}
