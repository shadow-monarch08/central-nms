import { WebSocket } from 'ws';
import { KioskWebSocketMessage } from '../../app/types/payment.types';

export interface KioskConnectionMeta {
  kioskId: string;
  connectedAt: number;
  lastPing: number;
  isAlive: boolean;
}

export interface DispatchResult {
  delivered: boolean;
  queued: boolean;
  kioskId: string;
  error?: string;
}

export class KioskHubService {
  private activeSockets: Map<string, WebSocket> = new Map();
  private socketMetadata: Map<WebSocket, KioskConnectionMeta> = new Map();
  private pendingQueues: Map<string, KioskWebSocketMessage[]> = new Map();
  private heartbeatInterval: NodeJS.Timeout | null = null;

  /**
   * Registers a newly connected Kiosk WebSocket instance.
   * If a previous socket exists for the same kioskId, it is gracefully closed.
   * Any pending queued messages are automatically flushed to the new socket.
   */
  register(kioskId: string, ws: WebSocket): void {
    if (!kioskId || typeof kioskId !== 'string') return;
    const id = kioskId.trim();
    if (!id) return;

    const existing = this.activeSockets.get(id);
    if (existing && existing !== ws) {
      try {
        existing.close(1000, 'Replaced by newer connection');
      } catch {
        // Ignore close error on stale socket
      }
      this.socketMetadata.delete(existing);
    }

    this.activeSockets.set(id, ws);
    this.socketMetadata.set(ws, {
      kioskId: id,
      connectedAt: Date.now(),
      lastPing: Date.now(),
      isAlive: true,
    });

    ws.on('pong', () => {
      const meta = this.socketMetadata.get(ws);
      if (meta) {
        meta.isAlive = true;
      }
    });

    ws.on('close', () => {
      this.unregister(id, ws);
    });

    ws.on('error', () => {
      this.unregister(id, ws);
    });

    // Auto-flush pending messages for this kiosk
    this.flushPending(id);
  }

  /**
   * Unregisters a disconnected or errored socket.
   */
  unregister(kioskId: string, ws: WebSocket): void {
    if (!kioskId) return;
    const id = kioskId.trim();
    this.socketMetadata.delete(ws);
    const current = this.activeSockets.get(id);
    if (current === ws) {
      this.activeSockets.delete(id);
    }
  }

  /**
   * Checks whether a kiosk has an active, OPEN WebSocket connection.
   */
  isConnected(kioskId: string): boolean {
    if (!kioskId) return false;
    const id = kioskId.trim();
    const ws = this.activeSockets.get(id);
    return Boolean(ws && ws.readyState === WebSocket.OPEN);
  }

  /**
   * Dispatches a structured event payload to the designated kiosk.
   * If the kiosk is not connected, the message is queued for automatic delivery upon reconnection.
   */
  dispatchToKiosk(kioskId: string, message: KioskWebSocketMessage): DispatchResult {
    if (!kioskId || typeof kioskId !== 'string' || kioskId.trim() === '') {
      return { delivered: false, queued: false, kioskId: '', error: 'Missing kioskId' };
    }
    const id = kioskId.trim();

    const ws = this.activeSockets.get(id);

    if (ws && ws.readyState === WebSocket.OPEN) {
      try {
        ws.send(JSON.stringify(message));
        return { delivered: true, queued: false, kioskId: id };
      } catch (err: any) {
        this.queueMessage(id, message);
        return { delivered: false, queued: true, kioskId: id, error: err.message };
      }
    }

    this.queueMessage(id, message);
    return { delivered: false, queued: true, kioskId: id };
  }

  private queueMessage(kioskId: string, message: KioskWebSocketMessage): void {
    if (!this.pendingQueues.has(kioskId)) {
      this.pendingQueues.set(kioskId, []);
    }
    const queue = this.pendingQueues.get(kioskId)!;
    queue.push(message);

    if (queue.length > 100) {
      queue.shift();
    }
  }

  private flushPending(kioskId: string): void {
    const queue = this.pendingQueues.get(kioskId);
    if (!queue || queue.length === 0) return;

    const ws = this.activeSockets.get(kioskId);
    if (!ws || ws.readyState !== WebSocket.OPEN) return;

    while (queue.length > 0) {
      const msg = queue.shift();
      if (msg) {
        try {
          ws.send(JSON.stringify(msg));
        } catch {
          queue.unshift(msg);
          break;
        }
      }
    }
  }

  getPendingMessages(kioskId: string): KioskWebSocketMessage[] {
    const id = kioskId ? kioskId.trim() : '';
    return [...(this.pendingQueues.get(id) || [])];
  }

  clearPendingMessages(kioskId: string): void {
    const id = kioskId ? kioskId.trim() : '';
    this.pendingQueues.delete(id);
  }

  getConnectedKiosks(): string[] {
    const list: string[] = [];
    for (const [kioskId, ws] of this.activeSockets.entries()) {
      if (ws.readyState === WebSocket.OPEN) {
        list.push(kioskId);
      }
    }
    return list;
  }

  startHeartbeat(intervalMs: number = 30000): void {
    if (this.heartbeatInterval) return;

    this.heartbeatInterval = setInterval(() => {
      for (const [ws, meta] of this.socketMetadata.entries()) {
        if (!meta.isAlive) {
          try {
            ws.terminate();
          } catch {
            // Ignore termination errors
          }
          this.unregister(meta.kioskId, ws);
          continue;
        }

        meta.isAlive = false;
        meta.lastPing = Date.now();
        try {
          ws.ping();
        } catch {
          this.unregister(meta.kioskId, ws);
        }
      }
    }, intervalMs);

    if (this.heartbeatInterval && typeof this.heartbeatInterval.unref === 'function') {
      this.heartbeatInterval.unref();
    }
  }

  stopHeartbeat(): void {
    if (this.heartbeatInterval) {
      clearInterval(this.heartbeatInterval);
      this.heartbeatInterval = null;
    }
  }

  reset(): void {
    this.stopHeartbeat();
    for (const [kioskId, ws] of this.activeSockets.entries()) {
      try {
        ws.close(1000, 'Hub reset');
      } catch {
        // Ignore
      }
    }
    this.activeSockets.clear();
    this.socketMetadata.clear();
    this.pendingQueues.clear();
  }
}

export const kioskHubService = new KioskHubService();
