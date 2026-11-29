import { Context } from 'hono';
import { Bindings } from '../../config/env';
import { kioskHubService } from '../../infrastructure/realtime/kioskHub.service';

export class KioskController {
  static async list(c: Context<{ Bindings: Bindings }>) {
    const connectedKiosks = kioskHubService.getConnectedKiosks();
    return c.json({
      connectedCount: connectedKiosks.length,
      kiosks: connectedKiosks,
      timestamp: Math.floor(Date.now() / 1000),
    });
  }

  static async getStatus(c: Context<{ Bindings: Bindings }>) {
    const kioskId = c.req.param('kioskId');
    if (!kioskId) {
      return c.json({ error: 'kioskId is required' }, 400);
    }

    const connected = kioskHubService.isConnected(kioskId);
    return c.json({
      kioskId,
      connected,
      timestamp: Math.floor(Date.now() / 1000),
    });
  }

  static async getPending(c: Context<{ Bindings: Bindings }>) {
    const kioskId = c.req.param('kioskId');
    if (!kioskId) {
      return c.json({ error: 'kioskId is required' }, 400);
    }

    const messages = kioskHubService.getPendingMessages(kioskId);
    return c.json({
      kioskId,
      count: messages.length,
      messages,
    });
  }

  static async clearPending(c: Context<{ Bindings: Bindings }>) {
    const kioskId = c.req.param('kioskId');
    if (!kioskId) {
      return c.json({ error: 'kioskId is required' }, 400);
    }

    kioskHubService.clearPendingMessages(kioskId);
    return c.json({
      status: 'ok',
      kioskId,
      cleared: true,
    });
  }
}
