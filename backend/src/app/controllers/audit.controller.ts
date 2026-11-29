import { Context } from 'hono';
import { Bindings, Variables } from '../../config/env';
import { AuditService } from '../services/audit.service';
import { AuditPayload } from '../types/audit.types';

export class AuditController {
  static async reconcile(c: Context<{ Bindings: Bindings; Variables: Variables }>) {
    const body = await c.req.json<AuditPayload>();
    if (!body || !body.nodeId || !body.auditDate || !body.summary || !body.signature) {
      return c.json({ success: false, message: 'Malformed audit reconciliation payload' }, 400);
    }

    const result = await AuditService.reconcile(c.env.DB, body);
    return c.json({
      success: true,
      auditDate: body.auditDate,
      reconciled: result.reconciled,
      isVerified: result.isVerified
    });
  }
}
