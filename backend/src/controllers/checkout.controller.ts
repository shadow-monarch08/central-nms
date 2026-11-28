import { Context } from 'hono';
import { Bindings, getConfig } from '../config/env';
import { OrderRepository } from '../db/repositories/order.repo';

function escapeHtml(str: any): string {
  if (str === null || str === undefined) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function renderStatusCard(params: {
  title: string;
  heading: string;
  message: string;
  subMessage?: string;
  icon?: string;
  borderColor?: string;
  headingColor?: string;
}): string {
  return `<!DOCTYPE html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(params.title)}</title></head>
    <body style="font-family:-apple-system,BlinkMacSystemFont,sans-serif;background:#0f172a;color:#fff;display:flex;justify-content:center;align-items:center;height:100vh;margin:0;padding:1rem;">
      <div style="max-width:400px;width:100%;text-align:center;border:1px solid ${params.borderColor || '#334155'};padding:2rem;border-radius:16px;background:#1e293b;">
        ${params.icon ? `<div style="font-size:3rem;margin-bottom:0.5rem;">${params.icon}</div>` : ''}
        <h2 style="margin:0 0 0.5rem 0;color:${params.headingColor || '#ffffff'};">${escapeHtml(params.heading)}</h2>
        <p style="color:#cbd5e1;margin:0 0 1rem 0;">${params.message}</p>
        ${params.subMessage ? `<p style="color:#94a3b8;font-size:0.875rem;">${params.subMessage}</p>` : ''}
      </div>
    </body></html>`;
}

function renderInteractiveCheckoutShell(params: {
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
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; background: #0f172a; color: #f8fafc; margin: 0; display: flex; align-items: center; justify-content: center; min-height: 100vh; padding: 16px; box-sizing: border-box; }
    .card { background: #1e293b; border: 1px solid #334155; border-radius: 16px; padding: 28px 24px; max-width: 420px; width: 100%; box-shadow: 0 20px 25px -5px rgba(0,0,0,0.4); }
    .badge { display: inline-block; font-size: 12px; font-weight: 600; padding: 4px 10px; border-radius: 9999px; margin-bottom: 12px; background: ${params.isTestMode ? '#78350f' : '#064e3b'}; color: ${params.isTestMode ? '#fcd34d' : '#6ee7b7'}; }
    .amount { font-size: 40px; font-weight: 800; margin: 8px 0 16px; color: #ffffff; }
    .meta { border-top: 1px solid #334155; border-bottom: 1px solid #334155; padding: 12px 0; margin-bottom: 24px; font-size: 14px; }
    .row { display: flex; justify-content: space-between; margin: 6px 0; color: #94a3b8; }
    .row span:last-child { color: #e2e8f0; font-weight: 500; }
    button { width: 100%; background: #2563eb; color: white; border: none; padding: 16px; border-radius: 12px; font-size: 16px; font-weight: 700; cursor: pointer; transition: background 0.15s; }
    button:hover { background: #1d4ed8; }
    button:active { transform: scale(0.99); }
    #status-box { display: none; margin-top: 16px; padding: 14px; border-radius: 10px; text-align: center; font-size: 14px; }
    .success { background: #064e3b; border: 1px solid #10b981; color: #d1fae5; }
    .error { background: #7f1d1d; border: 1px solid #ef4444; color: #fee2e2; }
  </style>
</head>
<body>
  <div class="card">
    <div class="badge">${params.isTestMode ? 'SANDBOX TEST MODE' : 'SECURE LIVE CHECKOUT'}</div>
    <h2 style="margin:0;font-size:20px;">PrintPulse Kiosk</h2>
    <div class="amount">₹${escapeHtml(params.amountInr)}</div>

    <div class="meta">
      <div class="row"><span>Order Reference</span><span>${escapeHtml(params.orderId)}</span></div>
      <div class="row"><span>Service</span><span>${escapeHtml(params.tokenDisplay)}</span></div>
      <div class="row"><span>Kiosk ID</span><span>${escapeHtml(params.deviceId)}</span></div>
    </div>

    <button id="pay-btn" onclick="openCheckout()">Pay ₹${escapeHtml(params.amountInr)} via UPI / Card</button>
    <div id="status-box"></div>
  </div>
  <script>${params.bodyScript}</script>
</body>
</html>`;
}

export class CheckoutController {
  /**
   * Serves a unified mobile-optimized Hosted Checkout page at GET /checkout/:orderId.
   * Supports Cashfree JS SDK v3, Razorpay Standard Checkout, and Mock Gateway redirection.
   */
  static async renderCheckout(c: Context<{ Bindings: Bindings }>) {
    const orderId = (c.req.param('orderId') || '').trim();
    const cfReturn = c.req.query('cf_return') === 'true';
    const db = c.env?.DB;
    const config = getConfig(c.env);

    if (!orderId || !db) {
      return c.html(
        renderStatusCard({
          title: 'Order Not Found',
          heading: 'Order Not Found',
          message: 'Invalid checkout session or database unavailable.',
        }),
        404
      );
    }

    const order = await OrderRepository.findById(db, orderId);
    if (!order) {
      return c.html(
        renderStatusCard({
          title: 'Order Not Found',
          heading: 'Order Not Found',
          message: `Order "${escapeHtml(orderId)}" does not exist.`,
        }),
        404
      );
    }

    const amountInr = (order.amount_paise / 100).toFixed(2);

    let notes: Record<string, any> = {};
    try {
      if (order.notes_json) notes = JSON.parse(order.notes_json);
    } catch {}

    // If returning from gateway 3DS/redirect, bounce immediately back to persisted kiosk returnOrigin
    if (cfReturn && typeof notes.returnOrigin === 'string') {
      try {
        const parsedOrigin = new URL(notes.returnOrigin);
        if (parsedOrigin.protocol === 'http:' || parsedOrigin.protocol === 'https:') {
          const bounceTarget = `${parsedOrigin.origin}/?order_id=${encodeURIComponent(order.order_id)}&cf_return=true`;
          return c.redirect(bounceTarget, 302);
        }
      } catch {
        // Invalid stored origin; fall through to status card
      }
    }

    if (order.status === 'paid') {
      return c.html(
        renderStatusCard({
          title: 'Payment Complete',
          heading: 'Payment Completed',
          icon: '✅',
          borderColor: '#10b981',
          headingColor: '#34d399',
          message: `₹${escapeHtml(amountInr)} has been received.`,
          subMessage: `Your print job has been queued at kiosk <strong>${escapeHtml(order.device_id)}</strong>.`,
        })
      );
    }

    if (cfReturn) {
      return c.html(
        renderStatusCard({
          title: 'Verifying Payment',
          heading: 'Payment Submitted',
          icon: '⏳',
          borderColor: '#3b82f6',
          headingColor: '#60a5fa',
          message: `Checking confirmation for order <strong>${escapeHtml(order.order_id)}</strong>.`,
          subMessage: `Your kiosk (<strong>${escapeHtml(order.device_id)}</strong>) will start printing automatically once the gateway confirms.`,
        })
      );
    }

    const tokenDisplay = notes.tokenNumber
      ? `Token #${String(notes.tokenNumber).padStart(2, '0')}`
      : 'Print Job';

    if (config.PAYMENT_GATEWAY === 'cashfree' && notes.paymentSessionId) {
      const cashfreeMode = config.CASHFREE_ENV === 'production' ? 'production' : 'sandbox';
      const bodyScript = `
        var cashfree = Cashfree({ mode: ${JSON.stringify(cashfreeMode)} });
        function openCheckout() {
          document.getElementById("status-box").style.display = "none";
          cashfree.checkout({
            paymentSessionId: ${JSON.stringify(notes.paymentSessionId)},
            redirectTarget: "_self"
          }).then(function(result) {
            if (result.error) {
              var box = document.getElementById("status-box");
              box.className = "error";
              box.style.display = "block";
              box.innerText = "Checkout error: " + (result.error.message || "Unable to initialize payment");
            }
          });
        }
        window.addEventListener("load", function() { setTimeout(openCheckout, 250); });
      `;

      return c.html(
        renderInteractiveCheckoutShell({
          isTestMode: cashfreeMode === 'sandbox',
          amountInr,
          orderId: order.order_id,
          tokenDisplay,
          deviceId: order.device_id,
          headScriptUrl: 'https://sdk.cashfree.com/js/v3/cashfree.js',
          bodyScript,
        })
      );
    }

    if (config.PAYMENT_GATEWAY === 'razorpay' && config.RAZORPAY_KEY_ID) {
      const isTestMode = config.RAZORPAY_KEY_ID.startsWith('rzp_test_');
      const bodyScript = `
        var options = {
          key: ${JSON.stringify(config.RAZORPAY_KEY_ID)},
          amount: ${JSON.stringify(order.amount_paise)},
          currency: ${JSON.stringify(order.currency || 'INR')},
          name: "PrintPulse Kiosk",
          description: ${JSON.stringify(tokenDisplay + ' — Print Service')},
          order_id: ${JSON.stringify(order.order_id)},
          theme: { color: "#2563eb" },
          handler: function (response) {
            var btn = document.getElementById("pay-btn");
            var box = document.getElementById("status-box");
            btn.style.display = "none";
            box.className = "success";
            box.style.display = "block";
            box.innerHTML = "✅ <strong>Payment Authorized!</strong><br/>Payment ID: " + response.razorpay_payment_id + "<br/>Your kiosk is now printing your document.";
          },
          modal: {
            ondismiss: function () {
              var box = document.getElementById("status-box");
              box.className = "error";
              box.style.display = "block";
              box.innerHTML = "Checkout cancelled. Click above to retry payment.";
            }
          }
        };
        var rzp = new Razorpay(options);
        rzp.on('payment.failed', function (resp) {
          var box = document.getElementById("status-box");
          box.className = "error";
          box.style.display = "block";
          box.innerHTML = "❌ Payment failed: " + (resp.error && resp.error.description ? resp.error.description : "Declined");
        });
        function openCheckout() {
          document.getElementById("status-box").style.display = "none";
          rzp.open();
        }
        window.addEventListener("load", function() { setTimeout(openCheckout, 300); });
      `;

      return c.html(
        renderInteractiveCheckoutShell({
          isTestMode,
          amountInr,
          orderId: order.order_id,
          tokenDisplay,
          deviceId: order.device_id,
          headScriptUrl: 'https://checkout.razorpay.com/v1/checkout.js',
          bodyScript,
        })
      );
    }

    // Fallback for Mock Mode: redirect straight to Mock Gateway UI
    const mockTarget = `${config.MOCK_GATEWAY_URL.replace(/\/+$/, '')}/checkout/${encodeURIComponent(orderId)}`;
    return c.redirect(mockTarget, 302);
  }
}
