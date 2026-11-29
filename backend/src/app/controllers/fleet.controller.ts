import { Context } from 'hono';
import { Bindings } from '../../config/env';
import { FleetService } from '../services/fleet.service';

export class FleetController {
  static async getKPIs(c: Context<{ Bindings: Bindings }>) {
    const kpis = await FleetService.getKPIs(c.env.DB);
    return c.json({ success: true, kpis });
  }
}
