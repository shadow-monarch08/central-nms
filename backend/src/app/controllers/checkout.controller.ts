import { Context } from 'hono';
import { Bindings, getConfig } from '../../config/env';
import { OrderRepository } from '../../infrastructure/db/repositories/order.repo';
import { OrderService } from '../services/order.service';
import {
  buildKioskReturnUrl,
  escapeHtml,
  renderCashfreeElementCheckoutHtml,
  renderInteractiveCheckoutShellHtml,
  renderStatusCardHtml,
} from '../views/checkout.view';

function parseSafeReturnOrigin(rawOrigin: unknown): string | null {
  if (typeof rawOrigin !== 'string' || rawOrigin.trim() === '') return null;
  try {
    const parsed = new URL(rawOrigin.trim());
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.origin;
    }
  } catch {
    // Ignore malformed returnOrigin
  }
  return null;
}

export class CheckoutController {
  /**
   * Serves a PrintPulse-themed Hosted Checkout page at GET /checkout/:orderId.
   * Reconciles Cashfree on ?cf_return=true and bounces cleanly back to Pi returnOrigin.
   */
  static async renderCheckout(c: Context<{ Bindings: Bindings }>) {
    const orderId = (c.req.param('orderId') || '').trim();
    const cfReturn = c.req.query('cf_return') === 'true';
    const db = c.env?.DB;
    const config = getConfig(c.env);

    if (!orderId || !db) {
      return c.html(
        renderStatusCardHtml({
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
        renderStatusCardHtml({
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

    const safeReturnOrigin = parseSafeReturnOrigin(notes.returnOrigin);

    if (cfReturn) {
      let resolvedPaid = order.status === 'paid';
      try {
        const syncResult = await OrderService.syncOrderStatus(db, orderId, {
          gatewayName: config.PAYMENT_GATEWAY || undefined,
          gatewayUrl: c.env?.MOCK_GATEWAY_URL ? String(c.env.MOCK_GATEWAY_URL) : undefined,
          centralPublicUrl: config.CENTRAL_PUBLIC_URL,
          clientId: config.CASHFREE_CLIENT_ID || undefined,
          clientSecret: config.CASHFREE_CLIENT_SECRET || undefined,
          cashfreeEnv: config.CASHFREE_ENV,
          paymentMethods: config.CASHFREE_PAYMENT_METHODS,
        });
        if (syncResult?.status === 'paid') {
          resolvedPaid = true;
        }
      } catch {
        // Non-fatal: continue bouncing back to Pi where poll/sync will retry
      }

      if (safeReturnOrigin) {
        return c.redirect(
          buildKioskReturnUrl(safeReturnOrigin, order.order_id, resolvedPaid ? 'paid' : 'incomplete'),
          302
        );
      }

      return c.html(
        renderStatusCardHtml(
          resolvedPaid
            ? {
                title: 'Payment Complete',
                heading: 'Payment Completed',
                icon: '✅',
                borderColor: '#10b981',
                headingColor: '#34d399',
                message: `₹${escapeHtml(amountInr)} has been received.`,
                subMessage: `Your print job has been queued at kiosk <strong>${escapeHtml(order.device_id)}</strong>.`,
              }
            : {
                title: 'Verifying Payment',
                heading: 'Payment Submitted',
                icon: '⏳',
                borderColor: '#3b82f6',
                headingColor: '#60a5fa',
                message: `Checking confirmation for order <strong>${escapeHtml(order.order_id)}</strong>.`,
                subMessage: `Your kiosk (<strong>${escapeHtml(order.device_id)}</strong>) will start printing automatically once the gateway confirms.`,
              }
        )
      );
    }

    if (order.status === 'paid') {
      if (safeReturnOrigin) {
        return c.redirect(buildKioskReturnUrl(safeReturnOrigin, order.order_id, 'paid'), 302);
      }
      return c.html(
        renderStatusCardHtml({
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

    const tokenDisplay = notes.tokenNumber
      ? `Token #${String(notes.tokenNumber).padStart(2, '0')}`
      : 'Print Job';

    if (config.PAYMENT_GATEWAY === 'cashfree' && notes.paymentSessionId) {
      return c.html(
        renderCashfreeElementCheckoutHtml({
          isTestMode: config.CASHFREE_ENV !== 'production',
          amountInr,
          orderId: order.order_id,
          tokenDisplay,
          deviceId: order.device_id,
          paymentSessionId: String(notes.paymentSessionId),
          returnUrlForClient: safeReturnOrigin,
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
          theme: { color: "#f97316" },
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
        renderInteractiveCheckoutShellHtml({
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

    const mockTarget = `${config.MOCK_GATEWAY_URL.replace(/\/+$/, '')}/checkout/${encodeURIComponent(orderId)}`;
    return c.redirect(mockTarget, 302);
  }

  /**
   * Lightweight status polling endpoint for the Central Checkout page (GET /checkout/:orderId/status).
   */
  static async getStatus(c: Context<{ Bindings: Bindings }>) {
    const orderId = (c.req.param('orderId') || '').trim();
    const db = c.env?.DB;
    const config = getConfig(c.env);

    if (!orderId || !db) {
      return c.json({ error: 'Order not found' }, 404);
    }

    try {
      const syncResult = await OrderService.syncOrderStatus(db, orderId, {
        gatewayName: config.PAYMENT_GATEWAY || undefined,
        gatewayUrl: c.env?.MOCK_GATEWAY_URL ? String(c.env.MOCK_GATEWAY_URL) : undefined,
        centralPublicUrl: config.CENTRAL_PUBLIC_URL,
        clientId: config.CASHFREE_CLIENT_ID || undefined,
        clientSecret: config.CASHFREE_CLIENT_SECRET || undefined,
        cashfreeEnv: config.CASHFREE_ENV,
      });
      if (!syncResult) {
        return c.json({ error: 'Order not found' }, 404);
      }
      return c.json({
        orderId: syncResult.orderId,
        status: syncResult.status,
        orderStatus: syncResult.orderStatus,
      });
    } catch {
      return c.json({ orderId, status: 'pending' });
    }
  }
}
