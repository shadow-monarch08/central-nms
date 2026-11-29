import { test, describe, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { kioskHubService } from '../src/infrastructure/realtime/kioskHub.service';
import { KioskWebSocketMessage } from '../src/app/types/payment.types';

describe('Kiosk Hub Service (Multi-tenant WebSocket Fleet Stream)', () => {
  beforeEach(() => {
    kioskHubService.reset();
  });

  function createMockSocket(onSend?: (data: string) => void) {
    const listeners: Record<string, Function[]> = {};
    return {
      readyState: 1, // WebSocket.OPEN
      send: (data: string) => {
        if (onSend) onSend(data);
      },
      on: (event: string, fn: Function) => {
        if (!listeners[event]) listeners[event] = [];
        listeners[event].push(fn);
      },
      emit: (event: string, ...args: any[]) => {
        (listeners[event] || []).forEach((fn) => fn(...args));
      },
      close: () => {},
      ping: () => {},
      terminate: () => {},
    } as any;
  }

  test('registers kiosk connection and confirms connected state', () => {
    const ws = createMockSocket();
    kioskHubService.register('kiosk_001', ws);

    assert.equal(kioskHubService.isConnected('kiosk_001'), true);
    assert.deepEqual(kioskHubService.getConnectedKiosks(), ['kiosk_001']);
  });

  test('unregisters socket on close event', () => {
    const ws = createMockSocket();
    kioskHubService.register('kiosk_002', ws);
    assert.equal(kioskHubService.isConnected('kiosk_002'), true);

    ws.emit('close');
    assert.equal(kioskHubService.isConnected('kiosk_002'), false);
    assert.equal(kioskHubService.getConnectedKiosks().length, 0);
  });

  test('dispatches event immediately to active open socket', () => {
    let sentPayload: any = null;
    const ws = createMockSocket((data) => {
      sentPayload = JSON.parse(data);
    });

    kioskHubService.register('kiosk_003', ws);

    const message: KioskWebSocketMessage = {
      type: 'PAYMENT_AUTHORIZED',
      jobId: 'job_441',
      orderId: 'ord_990',
      amount: 1500,
    };

    const res = kioskHubService.dispatchToKiosk('kiosk_003', message);

    assert.equal(res.delivered, true);
    assert.equal(res.queued, false);
    assert.notEqual(sentPayload, null);
    assert.equal(sentPayload.type, 'PAYMENT_AUTHORIZED');
    assert.equal(sentPayload.jobId, 'job_441');
    assert.equal(sentPayload.amount, 1500);
  });

  test('queues message for offline kiosk and auto-flushes on reconnection', () => {
    const message: KioskWebSocketMessage = {
      type: 'PAYMENT_AUTHORIZED',
      jobId: 'job_offline_01',
      orderId: 'ord_offline_01',
      amount: 800,
    };

    // Dispatch while kiosk is offline
    const res = kioskHubService.dispatchToKiosk('kiosk_offline', message);
    assert.equal(res.delivered, false);
    assert.equal(res.queued, true);

    const pending = kioskHubService.getPendingMessages('kiosk_offline');
    assert.equal(pending.length, 1);
    assert.equal(pending[0].jobId, 'job_offline_01');

    // Kiosk reconnects!
    const receivedOnReconnect: any[] = [];
    const ws = createMockSocket((data) => {
      receivedOnReconnect.push(JSON.parse(data));
    });

    kioskHubService.register('kiosk_offline', ws);

    // Auto-flush must have delivered queued messages immediately
    assert.equal(receivedOnReconnect.length, 1);
    assert.equal(receivedOnReconnect[0].jobId, 'job_offline_01');
    assert.equal(kioskHubService.getPendingMessages('kiosk_offline').length, 0);
  });

  test('handles replacing stale connection with new connection for same kioskId', () => {
    let staleClosed = false;
    const wsStale = createMockSocket();
    wsStale.close = () => {
      staleClosed = true;
    };

    kioskHubService.register('kiosk_replace', wsStale);

    const wsFresh = createMockSocket();
    kioskHubService.register('kiosk_replace', wsFresh);

    assert.equal(staleClosed, true, 'Stale connection must be closed');
    assert.equal(kioskHubService.isConnected('kiosk_replace'), true);
  });
});
