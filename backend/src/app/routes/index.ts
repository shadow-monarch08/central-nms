import { Hono } from 'hono';
import { Bindings, getConfig, Variables } from '../../config/env';
import { serveFrontendIndexHtml, serveFrontendStaticAsset } from '../../infrastructure/runtime/staticAssets';
import { CheckoutController } from '../controllers/checkout.controller';
import deviceRoutes from './device.routes';
import telemetryRoutes from './telemetry.routes';
import alertRoutes from './alert.routes';
import auditRoutes from './audit.routes';
import fleetRoutes from './fleet.routes';
import orderRoutes from './order.routes';
import webhookRoutes from './webhook.routes';
import escrowRoutes from './escrow.routes';
import kioskRoutes from './kiosk.routes';
import checkoutRoutes from './checkout.routes';
import vendorRoutes from './vendor.routes';

export function registerAppRoutes(app: Hono<{ Bindings: Bindings; Variables: Variables }>): void {
  // 1. Unified Checkout SPA Static Assets (/assets/*, /favicon.svg)
  app.get('/assets/*', async (c, next) => {
    const asset = await serveFrontendStaticAsset(c);
    return asset ?? next();
  });
  app.get('/favicon.svg', async (c, next) => {
    const asset = await serveFrontendStaticAsset(c);
    return asset ?? next();
  });

  // 2. Hosted Checkout & Compliance SPA Routes
  app.route('/checkout', checkoutRoutes);
  app.get('/api/v1/checkout/:orderId', CheckoutController.getSession);
  app.get('/legal/terms', (c) => serveFrontendIndexHtml(c, 200));
  app.get('/legal/refunds', (c) => serveFrontendIndexHtml(c, 200));
  app.get('/legal/privacy', (c) => serveFrontendIndexHtml(c, 200));
  app.get('/contact', (c) => serveFrontendIndexHtml(c, 200));

  // Optional Admin Control Plane SPA routes (disabled on public ngrok server by default)
  const adminSpaHandler = async (c: any, next: any) => {
    if (!getConfig(c.env).SERVE_ADMIN_UI) {
      return next();
    }
    return serveFrontendIndexHtml(c, 200);
  };
  app.get('/', adminSpaHandler);
  app.get('/alerts', adminSpaHandler);
  app.get('/claims', adminSpaHandler);
  app.get('/merchants', adminSpaHandler);

  // 3. Primary Control Plane API Routes under /api/v1
  app.route('/api/v1/devices', deviceRoutes);
  app.route('/api/v1/telemetry', telemetryRoutes);
  app.route('/api/v1/alerts', alertRoutes);
  app.route('/api/v1/audit', auditRoutes);
  app.route('/api/v1/fleet', fleetRoutes);
  app.route('/api/v1/orders', orderRoutes);
  app.route('/api/v1/vendors', vendorRoutes);
  app.route('/api/v1/payments/webhook', webhookRoutes);
  app.route('/api/v1/escrow', escrowRoutes);
  app.route('/api/v1/kiosks', kioskRoutes);

  // 4. Backwards-Compatibility Legacy Routes under /v1
  app.route('/v1/orders', orderRoutes);
  app.route('/v1/payments/webhook', webhookRoutes);
  app.route('/v1/escrow', escrowRoutes);
  app.route('/v1/kiosks', kioskRoutes);
}
