import { Context } from 'hono';
import { Bindings, Variables } from '../../config/env';
import { AlertService } from '../services/alert.service';
import { AlertPayload } from '../types/alert.types';

export class AlertController {
  static async record(c: Context<{ Bindings: Bindings; Variables: Variables }>) {
    const body = await c.req.json<AlertPayload>();
    if (!body || !body.nodeId || !body.alertId || !body.code || !body.severity) {
      return c.json({ success: false, message: 'Malformed alert payload' }, 400);
    }

    await AlertService.record(c.env.DB, body);
    return c.json({
      success: true,
      alertId: body.alertId,
      status: 'RECORDED'
    });
  }

  static async listActive(c: Context<{ Bindings: Bindings }>) {
    const alerts = await AlertService.listActive(c.env.DB);
    return c.json({ success: true, count: alerts.length, alerts });
  }
}
