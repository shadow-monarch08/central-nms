import { Context, Next } from 'hono';
import { Bindings, Variables } from '../config/env';
import { DeviceRepository } from '../db/repositories/device.repo';
import { hashBody, verifyHmac } from '../utils/crypto';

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
  const signature = c.req.header('x-device-signature');
  const timestampStr = c.req.header('x-device-timestamp');
  const secretHeader = c.req.header('x-device-secret');
  const authHeader = c.req.header('authorization');

  // Clone and read raw body text for payload extraction and hash verification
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

  // Extract deviceId from header, body, or query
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

  // Verify that device is registered in D1 database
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

  // --- 1. Primary Mode: HMAC-SHA256 Request Signing ---
  if (signature && timestampStr) {
    const timestamp = parseInt(timestampStr, 10);
    if (isNaN(timestamp)) {
      return c.json(
        {
          success: false,
          message: 'Bad Request: x-device-timestamp must be a valid numeric unix epoch timestamp (ms)'
        },
        400
      );
    }

    // Anti-replay protection: 5-minute drift limit
    const now = Date.now();
    const DRIFT_LIMIT_MS = 5 * 60 * 1000;
    if (Math.abs(now - timestamp) > DRIFT_LIMIT_MS) {
      return c.json(
        {
          success: false,
          message: 'Unauthorized: Request expired (timestamp drift exceeds 5 minutes)'
        },
        401
      );
    }

    // Canonical message: ${timestamp}:${method}:${path}:${bodyHash}
    const bodyHash = await hashBody(rawBodyText || '');
    const canonicalMessage = `${timestamp}:${c.req.method.toUpperCase()}:${c.req.path}:${bodyHash}`;

    const isValid = await verifyHmac(storedSecret, canonicalMessage, signature);
    if (!isValid) {
      return c.json(
        {
          success: false,
          message: 'Forbidden: Invalid cryptographic HMAC-SHA256 signature'
        },
        403
      );
    }

    c.set('deviceId', deviceId);
    return await next();
  }

  // --- 2. Fallback Mode: Direct Token (Dev / Testing) ---
  let token = secretHeader;
  if (!token && authHeader && authHeader.startsWith('Bearer ')) {
    token = authHeader.substring(7).trim();
  }

  if (token) {
    if (token !== storedSecret) {
      return c.json(
        {
          success: false,
          message: 'Forbidden: Invalid device secret token'
        },
        403
      );
    }

    console.warn(`[SECURITY DEV NOTICE] Device ${deviceId} authenticated using legacy direct secret token.`);
    c.set('deviceId', deviceId);
    return await next();
  }

  // --- 3. Neither signature nor token provided ---
  return c.json(
    {
      success: false,
      message: 'Unauthorized: Missing x-device-signature or x-device-secret credentials'
    },
    401
  );
}
