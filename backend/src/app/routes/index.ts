import { Hono } from 'hono';
import { Bindings, Variables } from '../../config/env';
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
import { renderLegalPageHtml } from '../views/legal.view';

export function registerAppRoutes(app: Hono<{ Bindings: Bindings; Variables: Variables }>): void {
  // 1. Hosted Checkout & Compliance Routes
  app.route('/checkout', checkoutRoutes);
  app.get('/legal/terms', (c) => c.html(renderLegalPageHtml('terms')));
  app.get('/legal/refunds', (c) => c.html(renderLegalPageHtml('refunds')));
  app.get('/legal/privacy', (c) => c.html(renderLegalPageHtml('privacy')));
  app.get('/contact', (c) => c.html(renderLegalPageHtml('contact')));

  // 2. Primary Control Plane API Routes under /api/v1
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

  // 3. Backwards-Compatibility Legacy Routes under /v1
  app.route('/v1/orders', orderRoutes);
  app.route('/v1/payments/webhook', webhookRoutes);
  app.route('/v1/escrow', escrowRoutes);
  app.route('/v1/kiosks', kioskRoutes);
}
