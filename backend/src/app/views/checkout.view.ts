export function escapeHtml(str: any): string {
  if (str === null || str === undefined) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export const COMPLIANCE_FOOTER = `
  <div class="legal-footer">
    <a href="/legal/terms" target="_blank" rel="noopener">Terms</a>
    <span>•</span>
    <a href="/legal/refunds" target="_blank" rel="noopener">Refund Policy</a>
    <span>•</span>
    <a href="/legal/privacy" target="_blank" rel="noopener">Privacy</a>
    <span>•</span>
    <a href="/contact" target="_blank" rel="noopener">Contact</a>
  </div>
`;

export const BASE_DARK_STYLE = `
  :root {
    --bg-canvas: #0b0f17;
    --bg-surface: #111827;
    --bg-elevated: #1a2234;
    --border-default: #27324a;
    --text-primary: #f8fafc;
    --text-secondary: #94a3b8;
    --accent-primary: #f97316;
    --accent-hover: #ea580c;
    --status-ok: #10b981;
    --status-err: #ef4444;
    --font-mono: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
  }
  * { box-sizing: border-box; }
  body {
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    background: radial-gradient(circle at top, #172033 0%, var(--bg-canvas) 68%);
    color: var(--text-primary);
    margin: 0;
    min-height: 100vh;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 16px;
  }
  .panel {
    background: var(--bg-surface);
    border: 1px solid var(--border-default);
    border-radius: 6px;
    padding: 24px 20px;
    max-width: 440px;
    width: 100%;
    box-shadow: 0 24px 48px rgba(0, 0, 0, 0.55);
  }
  .top-row { display: flex; justify-content: space-between; align-items: center; gap: 8px; margin-bottom: 14px; }
  .brand { font-family: var(--font-mono); font-size: 12px; font-weight: 800; letter-spacing: 0.08em; color: var(--text-secondary); }
  .badge { font-family: var(--font-mono); font-size: 11px; font-weight: 700; padding: 4px 8px; border-radius: 3px; text-transform: uppercase; letter-spacing: 0.05em; }
  .badge--test { background: rgba(245, 158, 11, 0.16); border: 1px solid rgba(245, 158, 11, 0.45); color: #fcd34d; }
  .badge--live { background: rgba(16, 185, 129, 0.16); border: 1px solid rgba(16, 185, 129, 0.45); color: #6ee7b7; }
  .amount { font-family: var(--font-mono); font-size: 38px; font-weight: 800; margin: 4px 0 14px; color: #fff; }
  .meta { border-top: 1px dashed var(--border-default); border-bottom: 1px dashed var(--border-default); padding: 10px 0; margin-bottom: 18px; font-size: 13px; }
  .row { display: flex; justify-content: space-between; gap: 12px; margin: 5px 0; color: var(--text-secondary); }
  .row span:last-child { font-family: var(--font-mono); color: var(--text-primary); font-weight: 600; word-break: break-all; text-align: right; }
  .tabs { display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px; margin-bottom: 14px; }
  .tab-btn { background: var(--bg-elevated); color: var(--text-secondary); border: 1px solid var(--border-default); padding: 9px 6px; border-radius: 4px; font-family: var(--font-mono); font-size: 11px; font-weight: 700; cursor: pointer; text-transform: uppercase; }
  .tab-btn.active { background: rgba(249, 115, 22, 0.16); border-color: var(--accent-primary); color: #fff; }
  .tab-btn.hidden { display: none; }
  .pane { display: none; }
  .pane.active { display: block; }
  .app-grid { display: flex; flex-direction: column; gap: 10px; }
  .app-slot { min-height: 48px; background: var(--bg-elevated); border: 1px solid var(--border-default); border-radius: 4px; padding: 4px; }
  .app-slot.hidden { display: none; }
  .qr-box { position: relative; display: flex; flex-direction: column; align-items: center; justify-content: center; min-height: 240px; background: #fff; border-radius: 6px; padding: 14px; color: #0f172a; }
  .qr-expired-overlay { position: absolute; inset: 0; background: rgba(11, 15, 23, 0.92); color: #fff; display: none; flex-direction: column; align-items: center; justify-content: center; gap: 10px; border-radius: 6px; padding: 16px; text-align: center; }
  .qr-expired-overlay.visible { display: flex; }
  .qr-timer { font-family: var(--font-mono); font-size: 12px; color: var(--text-secondary); text-align: center; margin-top: 8px; }
  .collect-wrap { background: var(--bg-elevated); border: 1px solid var(--border-default); border-radius: 4px; padding: 10px; margin-bottom: 12px; }
  .btn-primary { width: 100%; background: var(--accent-primary); color: #fff; border: none; padding: 14px; border-radius: 4px; font-family: var(--font-mono); font-size: 13px; font-weight: 800; letter-spacing: 0.04em; text-transform: uppercase; cursor: pointer; }
  .btn-primary:hover { background: var(--accent-hover); }
  .btn-primary:disabled { opacity: 0.55; cursor: not-allowed; }
  .btn-secondary { display: block; width: 100%; text-align: center; text-decoration: none; background: transparent; color: var(--text-secondary); border: 1px solid var(--border-default); padding: 11px; border-radius: 4px; font-family: var(--font-mono); font-size: 12px; font-weight: 700; margin-top: 12px; cursor: pointer; }
  .btn-secondary:hover { color: #fff; border-color: #475569; }
  #status-box { display: none; margin-top: 14px; padding: 12px; border-radius: 4px; text-align: center; font-size: 13px; font-family: var(--font-mono); }
  #status-box.success { display: block; background: rgba(16, 185, 129, 0.14); border: 1px solid var(--status-ok); color: #6ee7b7; }
  #status-box.error { display: block; background: rgba(239, 68, 68, 0.14); border: 1px solid var(--status-err); color: #fca5a5; }
  #status-box.info { display: block; background: rgba(59, 130, 246, 0.14); border: 1px solid #3b82f6; color: #93c5fd; }
  .legal-footer { display: flex; flex-wrap: wrap; justify-content: center; gap: 8px; margin-top: 18px; padding-top: 12px; border-top: 1px solid var(--border-default); font-size: 11px; color: var(--text-secondary); }
  .legal-footer a { color: var(--text-secondary); text-decoration: none; }
  .legal-footer a:hover { color: #fff; text-decoration: underline; }
`;

export function renderStatusCardHtml(params: {
  title: string;
  heading: string;
  message: string;
  subMessage?: string;
  icon?: string;
  borderColor?: string;
  headingColor?: string;
  actionHref?: string;
  actionLabel?: string;
}): string {
  return `<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(params.title)}</title><style>${BASE_DARK_STYLE}</style></head>
    <body>
      <div class="panel" style="text-align:center;border-color:${params.borderColor || 'var(--border-default)'};">
        ${params.icon ? `<div style="font-size:2.6rem;margin-bottom:0.5rem;">${params.icon}</div>` : ''}
        <h2 style="font-family:var(--font-mono);margin:0 0 0.5rem 0;color:${params.headingColor || '#ffffff'};">${escapeHtml(params.heading)}</h2>
        <p style="color:#cbd5e1;margin:0 0 0.75rem 0;font-size:14px;">${params.message}</p>
        ${params.subMessage ? `<p style="color:var(--text-secondary);font-size:13px;margin:0;">${params.subMessage}</p>` : ''}
        ${params.actionHref && params.actionLabel ? `<a class="btn-secondary" href="${escapeHtml(params.actionHref)}">${escapeHtml(params.actionLabel)}</a>` : ''}
        ${COMPLIANCE_FOOTER}
      </div>
    </body></html>`;
}

export function buildKioskReturnUrl(origin: string, orderId: string, cfStatus?: string): string {
  const base = `${origin}/?order_id=${encodeURIComponent(orderId)}&cf_return=true`;
  return cfStatus ? `${base}&cf_status=${encodeURIComponent(cfStatus)}` : base;
}

export function renderCashfreeElementCheckoutHtml(params: {
  isTestMode: boolean;
  amountInr: string;
  orderId: string;
  tokenDisplay: string;
  deviceId: string;
  paymentSessionId: string;
  returnUrlForClient: string | null;
}): string {
  const cancelHref = params.returnUrlForClient
    ? buildKioskReturnUrl(params.returnUrlForClient, params.orderId, 'cancelled')
    : null;
  const paidBounceUrl = params.returnUrlForClient
    ? buildKioskReturnUrl(params.returnUrlForClient, params.orderId, 'paid')
    : `/checkout/${encodeURIComponent(params.orderId)}?cf_return=true`;

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>[PRINTPULSE_PAY] ₹${escapeHtml(params.amountInr)}</title>
  <script src="https://sdk.cashfree.com/js/v3/cashfree.js"></script>
  <style>${BASE_DARK_STYLE}</style>
</head>
<body>
  <div class="panel">
    <div class="top-row">
      <div class="brand">[PRINTPULSE // UPI_TERMINAL]</div>
      <div class="badge ${params.isTestMode ? 'badge--test' : 'badge--live'}">${params.isTestMode ? 'SANDBOX TEST MODE' : 'SECURE LIVE UPI'}</div>
    </div>

    <div class="amount">₹${escapeHtml(params.amountInr)}</div>

    <div class="meta">
      <div class="row"><span>Order Ref</span><span>${escapeHtml(params.orderId)}</span></div>
      <div class="row"><span>Service</span><span>${escapeHtml(params.tokenDisplay)} (INR)</span></div>
      <div class="row"><span>Kiosk Node</span><span>${escapeHtml(params.deviceId)}</span></div>
    </div>

    <div class="tabs" id="method-tabs">
      <button type="button" class="tab-btn active" id="tab-apps" onclick="switchTab('apps')">UPI Apps</button>
      <button type="button" class="tab-btn" id="tab-qr" onclick="switchTab('qr')">Scan QR</button>
      <button type="button" class="tab-btn" id="tab-collect" onclick="switchTab('collect')">UPI ID</button>
    </div>

    <div id="pane-apps" class="pane active">
      <div class="app-grid">
        <div id="slot-gpay" class="app-slot"></div>
        <div id="slot-phonepe" class="app-slot"></div>
        <div id="slot-paytm" class="app-slot"></div>
      </div>
      <div id="apps-fallback-note" style="display:none;color:var(--text-secondary);font-size:12px;text-align:center;padding:12px 4px;">
        Direct UPI app buttons are available on mobile browsers. Use <strong>Scan QR</strong> or <strong>UPI ID</strong>.
      </div>
    </div>

    <div id="pane-qr" class="pane">
      <div class="qr-box">
        <div id="slot-qr"></div>
        <div id="qr-expired" class="qr-expired-overlay">
          <div style="font-family:var(--font-mono);font-weight:700;">QR CODE EXPIRED</div>
          <div style="font-size:12px;color:#cbd5e1;">Generate a fresh QR code to continue safely.</div>
          <button type="button" class="btn-primary" style="max-width:220px;" onclick="regenerateQr()">Generate New QR</button>
        </div>
      </div>
      <div class="qr-timer" id="qr-timer">QR expires in 05:00 — auto-confirms once paid</div>
    </div>

    <div id="pane-collect" class="pane">
      <div class="collect-wrap">
        <div id="slot-collect"></div>
      </div>
      <button type="button" id="pay-collect-btn" class="btn-primary" onclick="payWithCollect()">Pay ₹${escapeHtml(params.amountInr)} via UPI ID</button>
    </div>

    <div id="standard-fallback" style="display:none;margin-top:12px;">
      <button type="button" class="btn-primary" onclick="openStandardCheckout()">Open Standard Cashfree Checkout</button>
    </div>

    <div id="status-box"></div>
    ${cancelHref ? `<a class="btn-secondary" href="${escapeHtml(cancelHref)}">&larr; Cancel &amp; Return to Kiosk</a>` : ''}
    ${COMPLIANCE_FOOTER}
  </div>

  <script>
    (function () {
      var orderId = ${JSON.stringify(params.orderId)};
      var sessionId = ${JSON.stringify(params.paymentSessionId)};
      var mode = ${JSON.stringify(params.isTestMode ? 'sandbox' : 'production')};
      var paidRedirect = ${JSON.stringify(paidBounceUrl)};
      var statusUrl = '/checkout/' + encodeURIComponent(orderId) + '/status';
      var cashfree = null;
      var qrMounted = false;
      var collectMounted = false;
      var upiCollectComp = null;
      var upiQrComp = null;
      var appLoadErrors = 0;
      var totalApps = 3;
      var qrSecondsLeft = 300;
      var qrTimerHandle = null;
      var redirectTriggered = false;

      function setStatus(kind, msg) {
        var box = document.getElementById('status-box');
        if (!box) return;
        if (!msg) { box.style.display = 'none'; box.className = ''; return; }
        box.className = kind;
        box.style.display = 'block';
        box.textContent = msg;
      }

      function onPaidConfirmed() {
        if (redirectTriggered) return;
        redirectTriggered = true;
        setStatus('success', 'Payment confirmed! Returning to your kiosk print queue...');
        setTimeout(function () { window.location.replace(paidRedirect); }, 350);
      }

      function checkOrderStatus() {
        if (redirectTriggered) return;
        fetch(statusUrl, { cache: 'no-store' })
          .then(function (r) { return r.ok ? r.json() : null; })
          .then(function (data) {
            if (data && data.status === 'paid') {
              onPaidConfirmed();
            }
          })
          .catch(function () {});
      }

      setInterval(function () {
        if (!document.hidden) checkOrderStatus();
      }, 2000);
      document.addEventListener('visibilitychange', function () {
        if (!document.hidden) checkOrderStatus();
      });

      function startQrTimer() {
        if (qrTimerHandle) clearInterval(qrTimerHandle);
        qrSecondsLeft = 300;
        var exp = document.getElementById('qr-expired');
        if (exp) exp.classList.remove('visible');
        qrTimerHandle = setInterval(function () {
          qrSecondsLeft -= 1;
          var mins = String(Math.floor(Math.max(0, qrSecondsLeft) / 60)).padStart(2, '0');
          var secs = String(Math.max(0, qrSecondsLeft) % 60).padStart(2, '0');
          var timerEl = document.getElementById('qr-timer');
          if (timerEl) timerEl.textContent = 'QR expires in ' + mins + ':' + secs + ' — auto-confirms once paid';
          if (qrSecondsLeft <= 0) {
            clearInterval(qrTimerHandle);
            if (exp) exp.classList.add('visible');
          }
        }, 1000);
      }

      function mountQr() {
        if (!cashfree || qrMounted) return;
        qrMounted = true;
        try {
          upiQrComp = cashfree.create('upiQr', { values: { size: '210px' } });
          upiQrComp.on('loaderror', function () {
            document.getElementById('standard-fallback').style.display = 'block';
          });
          upiQrComp.on('ready', function () {
            startQrTimer();
            cashfree.pay({ paymentMethod: upiQrComp, paymentSessionId: sessionId })
              .then(function (result) {
                if (result && result.error) {
                  setStatus('error', result.error.message || 'Unable to generate UPI QR.');
                  document.getElementById('standard-fallback').style.display = 'block';
                  return;
                }
                if (result && result.paymentDetails) {
                  setStatus('info', 'Verifying payment confirmation...');
                  checkOrderStatus();
                }
              })
              .catch(function () {
                document.getElementById('standard-fallback').style.display = 'block';
              });
          });
          upiQrComp.mount('#slot-qr');
        } catch (e) {
          document.getElementById('standard-fallback').style.display = 'block';
        }
      }

      function mountCollect() {
        if (!cashfree || collectMounted) return;
        collectMounted = true;
        try {
          upiCollectComp = cashfree.create('upiCollect', {
            values: { placeholder: 'Enter UPI ID (e.g. testsuccess@gocash)' }
          });
          upiCollectComp.on('loaderror', function () {
            document.getElementById('standard-fallback').style.display = 'block';
          });
          upiCollectComp.mount('#slot-collect');
        } catch (e) {
          document.getElementById('standard-fallback').style.display = 'block';
        }
      }

      window.switchTab = function (tab) {
        ['apps', 'qr', 'collect'].forEach(function (k) {
          var t = document.getElementById('tab-' + k);
          var p = document.getElementById('pane-' + k);
          if (t) t.classList.toggle('active', k === tab);
          if (p) p.classList.toggle('active', k === tab);
        });
        if (tab === 'qr') mountQr();
        if (tab === 'collect') mountCollect();
      };

      window.regenerateQr = function () {
        qrMounted = false;
        var slot = document.getElementById('slot-qr');
        if (slot) slot.innerHTML = '';
        mountQr();
      };

      window.payWithCollect = function () {
        if (!cashfree || !upiCollectComp) return;
        var btn = document.getElementById('pay-collect-btn');
        if (btn) btn.disabled = true;
        setStatus('info', 'Sending UPI collect request...');
        cashfree.pay({ paymentMethod: upiCollectComp, paymentSessionId: sessionId })
          .then(function (result) {
            if (btn) btn.disabled = false;
            if (result && result.error) {
              setStatus('error', result.error.message || 'UPI collect request failed.');
              return;
            }
            if (result && result.paymentDetails) {
              setStatus('info', 'Verifying payment confirmation...');
              checkOrderStatus();
            }
          })
          .catch(function (err) {
            if (btn) btn.disabled = false;
            setStatus('error', (err && err.message) || 'Unable to process UPI payment.');
          });
      };

      window.openStandardCheckout = function () {
        if (!cashfree) return;
        try { sessionStorage.setItem('cf_launched_' + orderId, '1'); } catch (e) {}
        cashfree.checkout({ paymentSessionId: sessionId, redirectTarget: '_self' });
      };

      function initSdk() {
        if (typeof window.Cashfree !== 'function') {
          setStatus('error', 'Unable to load Cashfree SDK. Please check internet connectivity.');
          return;
        }
        cashfree = window.Cashfree({ mode: mode });

        var apps = [
          { key: 'gpay', label: 'Pay with Google Pay', slot: '#slot-gpay', containerId: 'slot-gpay' },
          { key: 'phonepe', label: 'Pay with PhonePe', slot: '#slot-phonepe', containerId: 'slot-phonepe' },
          { key: 'paytm', label: 'Pay with Paytm', slot: '#slot-paytm', containerId: 'slot-paytm' }
        ];

        apps.forEach(function (appCfg) {
          try {
            var comp = cashfree.create('upiApp', {
              values: { upiApp: appCfg.key, buttonText: appCfg.label, buttonIcon: true }
            });
            comp.on('loaderror', function () {
              var el = document.getElementById(appCfg.containerId);
              if (el) el.classList.add('hidden');
              appLoadErrors += 1;
              if (appLoadErrors >= totalApps) {
                var tabApps = document.getElementById('tab-apps');
                if (tabApps) tabApps.classList.add('hidden');
                var note = document.getElementById('apps-fallback-note');
                if (note) note.style.display = 'block';
                window.switchTab('qr');
              }
            });
            comp.on('click', function () {
              setStatus('info', 'Opening UPI app — approve payment and return here...');
              cashfree.pay({ paymentMethod: comp, paymentSessionId: sessionId })
                .then(function (result) {
                  if (result && result.error) {
                    setStatus('error', result.error.message || 'Unable to launch UPI app.');
                    document.getElementById('standard-fallback').style.display = 'block';
                    return;
                  }
                  if (result && result.paymentDetails) {
                    setStatus('info', 'Verifying payment confirmation...');
                    checkOrderStatus();
                  }
                })
                .catch(function (err) {
                  setStatus('error', (err && err.message) || 'Unable to launch UPI app.');
                  document.getElementById('standard-fallback').style.display = 'block';
                });
            });
            comp.mount(appCfg.slot);
          } catch (e) {
            appLoadErrors += 1;
          }
        });

        if (!/Android|iPhone|iPad|iPod/i.test(navigator.userAgent || '')) {
          window.switchTab('qr');
        }
      }

      window.addEventListener('pageshow', function (event) {
        if (event.persisted) {
          checkOrderStatus();
        }
      });

      if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', initSdk);
      } else {
        initSdk();
      }
    })();
  </script>
</body>
</html>`;
}

export function renderInteractiveCheckoutShellHtml(params: {
  isTestMode: boolean;
  amountInr: string;
  orderId: string;
  tokenDisplay: string;
  deviceId: string;
  headScriptUrl: string;
  bodyScript: string;
}): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>PrintPulse Checkout — ₹${escapeHtml(params.amountInr)}</title>
  <script src="${params.headScriptUrl}"></script>
  <style>${BASE_DARK_STYLE}</style>
</head>
<body>
  <div class="panel">
    <div class="top-row">
      <div class="brand">[PRINTPULSE_CHECKOUT]</div>
      <div class="badge ${params.isTestMode ? 'badge--test' : 'badge--live'}">${params.isTestMode ? 'SANDBOX TEST MODE' : 'SECURE LIVE CHECKOUT'}</div>
    </div>
    <div class="amount">₹${escapeHtml(params.amountInr)}</div>

    <div class="meta">
      <div class="row"><span>Order Reference</span><span>${escapeHtml(params.orderId)}</span></div>
      <div class="row"><span>Service</span><span>${escapeHtml(params.tokenDisplay)}</span></div>
      <div class="row"><span>Kiosk ID</span><span>${escapeHtml(params.deviceId)}</span></div>
    </div>

    <button id="pay-btn" class="btn-primary" onclick="openCheckout()">Pay ₹${escapeHtml(params.amountInr)} via UPI / Card</button>
    <div id="status-box"></div>
    ${COMPLIANCE_FOOTER}
  </div>
  <script>${params.bodyScript}</script>
</body>
</html>`;
}
