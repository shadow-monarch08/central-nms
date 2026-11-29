import { Context, Next } from 'hono';
import { Bindings, Variables } from '../../config/env';

/**
 * Enrollment Gate Middleware:
 * Inspects `x-fleet-key` header to ensure only hardware provisioned with the master
 * fleet key can access enrollment / registration routes.
 */
export async function fleetAuthMiddleware(
  c: Context<{ Bindings: Bindings; Variables: Variables }>,
  next: Next
) {
  const fleetKeyHeader = c.req.header('x-fleet-key');
  const expectedKey = c.env.FLEET_PROVISION_KEY;

  if (!expectedKey) {
    console.warn('[SECURITY ALERT] FLEET_PROVISION_KEY is not defined in environment bindings!');
  }

  if (!fleetKeyHeader || !expectedKey || fleetKeyHeader !== expectedKey) {
    return c.json(
      {
        success: false,
        message: 'Forbidden: Invalid or missing x-fleet-key provisioning key'
      },
      403
    );
  }

  await next();
}
