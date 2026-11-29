import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'crypto';
import WebSocket from 'ws';
import { createCentralServer } from '../src/infrastructure/runtime/server.node';
import { defaultCentralConfig } from '../src/config/env';
import { kioskHubService } from '../src/infrastructure/realtime/kioskHub.service';
import { idempotencyService } from '../src/infrastructure/cache/idempotency.service';

describe('Central Control Plane Node.js + WebSocket Runtime Integration', () => {
  let serverInstance: any;
  let port: number;
  const kioskId = 'kiosk_node_e2e_001';
  const kioskToken = defaultCentralConfig.KIOSK_API_TOKEN;
  const prevGateway = defaultCentralConfig.PAYMENT_GATEWAY;

  before(async () => {
    defaultCentralConfig.PAYMENT_GATEWAY = 'mock';
    await idempotencyService.clear();
    kioskHubService.reset();

    serverInstance = createCentralServer();
    await new Promise<void>((resolve) => {
      serverInstance.server.listen(0, '127.0.0.1', () => {
        port = serverInstance.server.address().port;
        resolve();
      });
    });
  });

  after(async () => {
    defaultCentralConfig.PAYMENT_GATEWAY = prevGateway;
    kioskHubService.reset();
    await idempotencyService.close();
    try {
      serverInstance.wss.close();
    } catch {}
    await new Promise<void>((resolve) => {
      serverInstance.server.close(() => resolve());
    });
  });

  test('accepts authenticated WebSocket upgrade and relays PAYMENT_AUTHORIZED over stream', async () => {
    const wsUrl = `ws://127.0.0.1:${port}/api/v1/kiosks/stream?kioskId=${kioskId}&token=${kioskToken}`;
    const ws = new WebSocket(wsUrl);

    const receivedMessages: any[] = [];
    const openPromise = new Promise<void>((resolve) => {
      ws.on('open', () => resolve());
    });

    ws.on('message', (data) => {
      receivedMessages.push(JSON.parse(data.toString()));
    });

    await openPromise;
    assert.equal(ws.readyState, WebSocket.OPEN);

    // Initial greeting check
    await new Promise((r) => setTimeout(r, 100));
    assert.ok(receivedMessages.length >= 1);
    assert.equal(receivedMessages[0].type, 'INFO');
    assert.equal(receivedMessages[0].kioskId, kioskId);

    // Verify kioskHub recognizes socket as connected
    assert.equal(kioskHubService.isConnected(kioskId), true);

    // Now send a signed payment webhook to the running HTTP server
    const timestamp = Math.floor(Date.now() / 1000);
    const eventId = `evt_node_e2e_${Date.now()}`;
    const payload = {
      event: 'payment.captured',
      event_id: eventId,
      timestamp,
      kioskId,
      jobId: 'job_node_print_777',
      orderId: 'ord_node_print_777',
      amount: 1400,
      currency: 'INR',
      status: 'captured',
      payload: {
        payment: {
          id: `pay_${Date.now()}`,
          amount: 1400,
          created_at: timestamp,
          notes: { kioskId, jobId: 'job_node_print_777' },
        },
      },
    };

    const raw = JSON.stringify(payload);
    const signature = crypto
      .createHmac('sha256', defaultCentralConfig.WEBHOOK_SECRET)
      .update(raw)
      .digest('hex');

    const webhookRes = await fetch(`http://127.0.0.1:${port}/api/v1/payments/webhook`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Gateway-Signature': signature,
        'X-Gateway-Timestamp': timestamp.toString(),
        'X-Gateway-Event-Id': eventId,
      },
      body: raw,
    });

    assert.equal(webhookRes.status, 200);
    const resBody = (await webhookRes.json()) as any;
    assert.equal(resBody.processed, true);
    assert.equal(resBody.dispatched, true);

    // Wait 100ms for WebSocket delivery
    await new Promise((r) => setTimeout(r, 100));

    const authMsg = receivedMessages.find((m) => m.type === 'PAYMENT_AUTHORIZED');
    assert.notEqual(authMsg, undefined);
    assert.equal(authMsg.jobId, 'job_node_print_777');
    assert.equal(authMsg.orderId, 'ord_node_print_777');
    assert.equal(authMsg.amount, 1400);

    // Test WebSocket PING -> PONG
    ws.send(JSON.stringify({ type: 'PING' }));
    await new Promise((r) => setTimeout(r, 100));
    const pongMsg = receivedMessages.find((m) => m.type === 'PONG');
    assert.notEqual(pongMsg, undefined);
    assert.equal(pongMsg.kioskId, kioskId);

    ws.close();
    await new Promise((r) => setTimeout(r, 50));
    assert.equal(kioskHubService.isConnected(kioskId), false);
  });

  test('rejects WebSocket connection with invalid token', async () => {
    const wsUrl = `ws://127.0.0.1:${port}/api/v1/kiosks/stream?kioskId=bad_kiosk&token=invalid_token_12345`;
    const ws = new WebSocket(wsUrl);

    let errorOccurred = false;
    await new Promise<void>((resolve) => {
      ws.on('error', () => {
        errorOccurred = true;
        resolve();
      });
      ws.on('open', () => {
        ws.close();
        resolve();
      });
    });

    assert.equal(errorOccurred, true);
  });
});
