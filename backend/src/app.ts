import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { Bindings, Variables, getConfig } from './config/env';
import { errorHandler } from './app/middlewares/error.middleware';
import { registerAppRoutes } from './app/routes';
import { kioskHubService } from './infrastructure/realtime/kioskHub.service';
import { idempotencyService } from './infrastructure/cache/idempotency.service';

const app = new Hono<{ Bindings: Bindings; Variables: Variables }>();

app.use(
  '*',
  cors({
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
      'x-admin-key',
    ],
  })
);

// Automatic Node.js D1 database shimming for unit tests and local execution
app.use('*', async (c, next) => {
  if (!c.env) {
    (c as any).env = {};
  }
  if (!c.env.DB && typeof process !== 'undefined' && process.versions?.node) {
    try {
      const { getOrCreateNodeDatabase } = require('./infrastructure/db/nodeDb');
      const { d1 } = getOrCreateNodeDatabase();
      c.env.DB = d1;
    } catch {
      // Ignore if better-sqlite3 is not available in environment
    }
  }
  await next();
});

app.onError(errorHandler);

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

registerAppRoutes(app);

export default app;
