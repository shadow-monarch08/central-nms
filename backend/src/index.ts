import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { Bindings, Variables, getConfig } from './config/env';
import { errorHandler } from './middlewares/error.middleware';
import deviceRoutes from './routes/device.routes';
import telemetryRoutes from './routes/telemetry.routes';
import alertRoutes from './routes/alert.routes';
import auditRoutes from './routes/audit.routes';
import fleetRoutes from './routes/fleet.routes';
import orderRoutes from './routes/order.routes';
import webhookRoutes from './routes/webhook.routes';
import escrowRoutes from './routes/escrow.routes';
import kioskRoutes from './routes/kiosk.routes';
import checkoutRoutes from './routes/checkout.routes';
import { kioskHubService } from './services/kioskHub.service';
import { idempotencyService } from './services/idempotency.service';

const app = new Hono<{ Bindings: Bindings; Variables: Variables }>();

// 1. Global Middlewares
app.use('*', cors({
  origin: '*',
  allowMethods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
  allowHeaders: [
    'Content-Type',
    'Authorization',
    'x-device-secret',
    'x-device-id',
    'x-device-timestamp',
    'x-device-signature',
    'x-fleet-key',
    'If-Modified-Since',
    'x-gateway-signature',
    'x-gateway-timestamp',
    'x-gateway-event-id',
    'x-razorpay-signature',
    'x-signature',
    'x-timestamp',
    'x-event-id',
    'x-kiosk-id',
    'x-kiosk-token',
  ]
}));

// Automatic Node.js D1 database shimming for unit tests and local execution
app.use('*', async (c, next) => {
  if (!c.env) {
    (c as any).env = {};
  }
  if (!c.env.DB && typeof process !== 'undefined' && process.versions?.node) {
    try {
      const { getOrCreateNodeDatabase } = require('./db/nodeDb');
      const { d1 } = getOrCreateNodeDatabase();
      c.env.DB = d1;
    } catch {
      // Ignore if better-sqlite3 is not available in environment
    }
  }
  await next();
});

app.onError(errorHandler);

// 2. Health check route handler
const healthHandler = (c: any) => {
  const config = getConfig(c.env);
  const connectedKiosks = kioskHubService.getConnectedKiosks();
  const idempotencyStatus = idempotencyService.getStatus();

  return c.json({
    status: 'healthy',
    service: 'PrintPulse Central Control Plane (NMS + Payment)',
    runtime: typeof process !== 'undefined' && process.versions?.node ? 'Node.js' : 'Cloudflare Workers (Hono)',
    paymentGateway: config.PAYMENT_GATEWAY,
    timestamp: Math.floor(Date.now() / 1000),
    timeIso: new Date().toISOString(),
    connectedKiosksCount: connectedKiosks.length,
    connectedKiosks,
    idempotency: idempotencyStatus,
    commission: {
      percent: config.COMMISSION_PERCENT,
      maxCapPaise: config.COMMISSION_MAX_CAP_PAISE,
    },
  });
};

app.get('/health', healthHandler);
app.get('/v1/health', healthHandler);
app.get('/api/v1/health', healthHandler);

// 3. Hosted Checkout Routes
app.route('/checkout', checkoutRoutes);

// 4. Mount Primary Control Plane API Routes under /api/v1
app.route('/api/v1/devices', deviceRoutes);
app.route('/api/v1/telemetry', telemetryRoutes);
app.route('/api/v1/alerts', alertRoutes);
app.route('/api/v1/audit', auditRoutes);
app.route('/api/v1/fleet', fleetRoutes);
app.route('/api/v1/orders', orderRoutes);
app.route('/api/v1/payments/webhook', webhookRoutes);
app.route('/api/v1/escrow', escrowRoutes);
app.route('/api/v1/kiosks', kioskRoutes);

// 5. Mount Backwards-Compatibility Routes under /v1
app.route('/v1/orders', orderRoutes);
app.route('/v1/payments/webhook', webhookRoutes);
app.route('/v1/escrow', escrowRoutes);
app.route('/v1/kiosks', kioskRoutes);

export default app;
