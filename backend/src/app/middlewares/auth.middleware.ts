import { Context, Next } from 'hono';
import { Bindings, Variables, getConfig } from '../../config/env';
import { DeviceRepository } from '../../infrastructure/db/repositories/device.repo';
import { constantTimeEqual, hashBody, verifyHmac } from '../utils/crypto';

async function readRawAndParsedBody(c: Context<{ Bindings: Bindings; Variables: Variables }>) {
  let rawBodyText = '';
  let parsedBody: any = null;
  try {
    rawBodyText = await c.req.raw.clone().text();
    if (rawBodyText) {
      parsedBody = JSON.parse(rawBodyText);
    }
  } catch {
    // Non-JSON or empty body
  }
  return { rawBodyText, parsedBody };
}

async function verifyRequestHmacOrToken(params: {
  c: Context<{ Bindings: Bindings; Variables: Variables }>;
  deviceId: string;
  storedSecret: string;
  rawBodyText: string;
}): Promise<{ ok: true } | { ok: false; status: 400 | 401 | 403; message: string }> {
  const { c, deviceId, storedSecret, rawBodyText } = params;
  const signature = c.req.header('x-device-signature');
  const timestampStr = c.req.header('x-device-timestamp');
  const secretHeader = c.req.header('x-device-secret');
  const authHeader = c.req.header('authorization');

  if (signature && timestampStr) {
    const timestamp = parseInt(timestampStr, 10);
    if (isNaN(timestamp)) {
      return {
        ok: false,
        status: 400,
        message: 'Bad Request: x-device-timestamp must be a valid numeric unix epoch timestamp (ms)',
      };
    }

    const now = Date.now();
    const DRIFT_LIMIT_MS = 5 * 60 * 1000;
    if (Math.abs(now - timestamp) > DRIFT_LIMIT_MS) {
      return {
        ok: false,
        status: 401,
        message: 'Unauthorized: Request expired (timestamp drift exceeds 5 minutes)',
      };
    }

    const bodyHash = await hashBody(rawBodyText || '');
    const canonicalMessage = `${timestamp}:${c.req.method.toUpperCase()}:${c.req.path}:${bodyHash}`;
    const isValid = await verifyHmac(storedSecret, canonicalMessage, signature);
    if (!isValid) {
      return {
        ok: false,
        status: 403,
        message: 'Forbidden: Invalid cryptographic HMAC-SHA256 signature',
      };
    }
    return { ok: true };
  }

  let token = secretHeader;
  if (!token && authHeader && authHeader.startsWith('Bearer ')) {
    token = authHeader.substring(7).trim();
  }

  if (token) {
    if (!constantTimeEqual(token, storedSecret)) {
      return {
        ok: false,
        status: 403,
        message: 'Forbidden: Invalid device secret token',
      };
    }
    console.warn(`[SECURITY DEV NOTICE] Device ${deviceId} authenticated using legacy direct secret token.`);
    return { ok: true };
  }

  return {
    ok: false,
    status: 401,
    message: 'Unauthorized: Missing x-device-signature or x-device-secret credentials',
  };
}

/**
 * Operational Gate Middleware:
 * Protects operational routes (/telemetry, /alerts, /audit) using:
 * 1. Primary Mode: HMAC-SHA256 request signing with a 5-minute anti-replay drift window.
 * 2. Fallback Mode: Direct device secret token (x-device-secret or Bearer) for dev/testing.
 */
export async function deviceAuthMiddleware(
  c: Context<{ Bindings: Bindings; Variables: Variables }>,
  next: Next
) {
  const { rawBodyText, parsedBody } = await readRawAndParsedBody(c);

  const deviceId =
    c.req.header('x-device-id') ||
    parsedBody?.nodeId ||
    parsedBody?.deviceId ||
    c.req.query('deviceId');

  if (!deviceId) {
    return c.json(
      {
        success: false,
        message: 'Bad Request: x-device-id header or nodeId in payload is required to authenticate device'
      },
      400
    );
  }

  const storedSecret = await DeviceRepository.findSecret(c.env.DB, deviceId);
  if (!storedSecret) {
    return c.json(
      {
        success: false,
        message: 'Forbidden: Unknown or unregistered device'
      },
      403
    );
  }

  const check = await verifyRequestHmacOrToken({ c, deviceId, storedSecret, rawBodyText });
  if (!check.ok) {
    return c.json({ success: false, message: check.message }, check.status);
  }

  c.set('deviceId', deviceId);
  return await next();
}

/**
 * Order Route Authentication Middleware:
 * Enforces per-kiosk HMAC-SHA256 signing when ORDER_AUTH_REQUIRED is enabled (always ON in production).
 * Rejects REVOKED devices and cross-kiosk spoofing (when deviceId is validated against body.kioskId).
 */
export async function orderAuthMiddleware(
  c: Context<{ Bindings: Bindings; Variables: Variables }>,
  next: Next
) {
  const config = getConfig(c.env);
  const { rawBodyText, parsedBody } = await readRawAndParsedBody(c);
  const hasAuthHeaders = Boolean(
    c.req.header('x-device-signature') ||
      c.req.header('x-device-secret') ||
      c.req.header('x-kiosk-token') ||
      c.req.header('authorization')
  );

  // In non-production dev/tests, allow legacy unauthenticated calls unless ORDER_AUTH_REQUIRED=true or auth headers were explicitly sent
  if (!config.ORDER_AUTH_REQUIRED && !hasAuthHeaders) {
    return await next();
  }

  const deviceId = (
    c.req.header('x-device-id') ||
    c.req.header('x-kiosk-id') ||
    parsedBody?.kioskId ||
    parsedBody?.deviceId ||
    c.req.query('deviceId') ||
    c.req.query('kioskId') ||
    ''
  ).trim();

  if (!deviceId) {
    return c.json(
      { success: false, message: 'Unauthorized: x-device-id or kioskId is required for order authentication' },
      401
    );
  }

  const device = c.env?.DB ? await DeviceRepository.findById(c.env.DB, deviceId) : null;
  if (device?.claim_status === 'REVOKED') {
    return c.json({ success: false, message: 'Forbidden: Kiosk claim has been revoked' }, 403);
  }

  // Prefer registered device secret; allow shared KIOSK_API_TOKEN only when explicitly opted-in outside production
  const candidateSecret =
    device?.device_secret ||
    (config.ALLOW_SHARED_KIOSK_TOKEN ? config.KIOSK_API_TOKEN : null);

  if (!candidateSecret) {
    return c.json(
      { success: false, message: 'Forbidden: Unknown or unregistered kiosk device' },
      403
    );
  }

  // Support x-kiosk-token only when ALLOW_SHARED_KIOSK_TOKEN is active in non-production
  const kioskTokenHeader = c.req.header('x-kiosk-token');
  if (!c.req.header('x-device-signature') && config.ALLOW_SHARED_KIOSK_TOKEN && kioskTokenHeader) {
    if (!constantTimeEqual(kioskTokenHeader, config.KIOSK_API_TOKEN)) {
      return c.json({ success: false, message: 'Forbidden: Invalid x-kiosk-token' }, 403);
    }
    c.set('deviceId', deviceId);
    return await next();
  }

  let check = await verifyRequestHmacOrToken({
    c,
    deviceId,
    storedSecret: candidateSecret,
    rawBodyText,
  });

  // If registered device signed with shared dev KIOSK_API_TOKEN while ALLOW_SHARED_KIOSK_TOKEN is true
  if (!check.ok && device?.device_secret && config.ALLOW_SHARED_KIOSK_TOKEN && config.KIOSK_API_TOKEN !== device.device_secret) {
    const sharedCheck = await verifyRequestHmacOrToken({
      c,
      deviceId,
      storedSecret: config.KIOSK_API_TOKEN,
      rawBodyText,
    });
    if (sharedCheck.ok) {
      check = sharedCheck;
    }
  }

  if (!check.ok) {
    return c.json({ success: false, message: check.message }, check.status);
  }

  c.set('deviceId', deviceId);
  return await next();
}

/**
 * Administrative Gate Middleware for vendor onboarding and device binding routes.
 */
export async function adminAuthMiddleware(
  c: Context<{ Bindings: Bindings; Variables: Variables }>,
  next: Next
) {
  const config = getConfig(c.env);
  if (!config.ADMIN_API_KEY) {
    return c.json(
      { success: false, message: 'Service Unavailable: ADMIN_API_KEY is not configured' },
      503
    );
  }

  const rawAuth = c.req.header('authorization') || '';
  const bearerToken = rawAuth.startsWith('Bearer ') ? rawAuth.slice(7).trim() : '';
  const adminKey = (c.req.header('x-admin-key') || bearerToken || '').trim();

  if (!adminKey) {
    return c.json({ success: false, message: 'Unauthorized: Missing x-admin-key credential' }, 401);
  }

  if (!constantTimeEqual(adminKey, config.ADMIN_API_KEY)) {
    return c.json({ success: false, message: 'Forbidden: Invalid admin credential' }, 403);
  }

  return await next();
}
