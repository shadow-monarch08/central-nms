import { Context } from 'hono';
import { Bindings, Variables } from '../../config/env';
import { TelemetryService } from '../services/telemetry.service';
import { TelemetryPayload } from '../types/telemetry.types';

export class TelemetryController {
  static async record(c: Context<{ Bindings: Bindings; Variables: Variables }>) {
    const body = await c.req.json<TelemetryPayload>();
    if (!body || !body.nodeId || !body.vitals || !body.network) {
      return c.json({ success: false, message: 'Malformed telemetry payload' }, 400);
    }

    const result = await TelemetryService.record(c.env.DB, body);
    return c.json({ success: true, ...result });
  }

  static async getLatest(c: Context<{ Bindings: Bindings; Variables: Variables }>) {
    const deviceId = c.req.param('deviceId');
    const since = c.req.query('since') || c.req.header('if-modified-since');

    if (!deviceId) {
      return c.json({ success: false, message: 'deviceId is required' }, 400);
    }

    const result = await TelemetryService.getLatest(c.env.DB, deviceId, since);

    if (!result.found) {
      return c.json({ success: false, message: 'No telemetry snapshots found for this device' }, 404);
    }

    if (result.notModified) {
      return c.body(null, 304);
    }

    const snapshot = result.snapshot!;
    let printers = [];
    try {
      printers = snapshot.printers_json ? JSON.parse(snapshot.printers_json) : [];
    } catch {
      printers = [];
    }

    return c.json({
      success: true,
      snapshot: {
        ...snapshot,
        printers
      }
    }, 200);
  }
}
