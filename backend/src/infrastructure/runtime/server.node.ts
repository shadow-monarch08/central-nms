import http, { IncomingMessage } from 'http';
import { URL } from 'url';
import { Socket } from 'net';
import crypto from 'crypto';
import { WebSocketServer, WebSocket } from 'ws';
import { getRequestListener } from '@hono/node-server';
import app from '../../index';
import { getConfig, defaultCentralConfig } from '../../config/env';
import { getOrCreateNodeDatabase } from '../db/nodeDb';
import { kioskHubService } from '../realtime/kioskHub.service';
import { idempotencyService } from '../cache/idempotency.service';
import { centralEscrowService } from '../../app/services/centralEscrow.service';

export interface CentralServerInstance {
  server: http.Server;
  wss: WebSocketServer;
  app: typeof app;
}

export function createCentralServer(customApp = app): CentralServerInstance {
  const { d1 } = getOrCreateNodeDatabase();

  // Middleware ensuring c.env.DB and environment variables are populated for Node runtime
  if (!(customApp as any).__nodeDbMiddlewareAttached) {
    (customApp as any).__nodeDbMiddlewareAttached = true;
    customApp.use('*', async (c, next) => {
      if (!c.env) {
        (c as any).env = {};
      }
      if (!c.env.DB) {
        c.env.DB = d1;
      }
      const cfg = getConfig();
      c.env.WEBHOOK_SECRET = c.env.WEBHOOK_SECRET || cfg.WEBHOOK_SECRET;
      c.env.MOCK_GATEWAY_URL = c.env.MOCK_GATEWAY_URL || cfg.MOCK_GATEWAY_URL;
      c.env.COMMISSION_PERCENT = c.env.COMMISSION_PERCENT ?? cfg.COMMISSION_PERCENT;
      c.env.COMMISSION_MAX_CAP_PAISE = c.env.COMMISSION_MAX_CAP_PAISE ?? cfg.COMMISSION_MAX_CAP_PAISE;
      c.env.TIMESTAMP_SKEW_TOLERANCE_SECONDS = c.env.TIMESTAMP_SKEW_TOLERANCE_SECONDS ?? cfg.TIMESTAMP_SKEW_TOLERANCE_SECONDS;
      await next();
    });
  }

  const requestListener = getRequestListener(customApp.fetch);
  const server = http.createServer(requestListener);
  const wss = new WebSocketServer({ noServer: true });

  server.on('upgrade', (request: IncomingMessage, socket: Socket, head: Buffer) => {
    try {
      const parsedUrl = new URL(request.url || '', `http://${request.headers.host || '127.0.0.1'}`);

      // Support both unified /api/v1/kiosks/stream and legacy /v1/kiosks/stream
      if (
        parsedUrl.pathname !== '/api/v1/kiosks/stream' &&
        parsedUrl.pathname !== '/v1/kiosks/stream'
      ) {
        socket.end('HTTP/1.1 404 Not Found\r\nConnection: close\r\n\r\n');
        return;
      }

      // Extract credentials from custom headers, authorization header, or query params
      const kioskIdHeader = request.headers['x-kiosk-id'];
      const kioskTokenHeader = request.headers['x-kiosk-token'];
      const authHeader = request.headers['authorization'];
      const bearerToken =
        typeof authHeader === 'string' && authHeader.startsWith('Bearer ')
          ? authHeader.slice(7).trim()
          : undefined;

      const kioskId =
        (Array.isArray(kioskIdHeader) ? kioskIdHeader[0] : kioskIdHeader) ||
        parsedUrl.searchParams.get('kioskId') ||
        parsedUrl.searchParams.get('kiosk_id');

      const kioskToken =
        (Array.isArray(kioskTokenHeader) ? kioskTokenHeader[0] : kioskTokenHeader) ||
        bearerToken ||
        parsedUrl.searchParams.get('token') ||
        parsedUrl.searchParams.get('kioskToken');

      // Validate kioskId presence
      if (!kioskId || kioskId.trim() === '') {
        const body = 'Missing x-kiosk-id';
        socket.end(
          `HTTP/1.1 401 Unauthorized\r\nConnection: close\r\nContent-Length: ${Buffer.byteLength(body)}\r\n\r\n${body}`
        );
        return;
      }

      // Validate token in constant time if configured
      const cfg = getConfig();
      const tokenToValidate = cfg.KIOSK_API_TOKEN || defaultCentralConfig.KIOSK_API_TOKEN;
      if (tokenToValidate) {
        const isTokenValid =
          typeof kioskToken === 'string' &&
          kioskToken.length === tokenToValidate.length &&
          crypto.timingSafeEqual(Buffer.from(kioskToken), Buffer.from(tokenToValidate));

        if (!isTokenValid) {
          const body = 'Invalid x-kiosk-token';
          socket.end(
            `HTTP/1.1 401 Unauthorized\r\nConnection: close\r\nContent-Length: ${Buffer.byteLength(body)}\r\n\r\n${body}`
          );
          return;
        }
      }

      wss.handleUpgrade(request, socket, head, (ws) => {
        wss.emit('connection', ws, request, kioskId.trim());
      });
    } catch {
      socket.end('HTTP/1.1 400 Bad Request\r\nConnection: close\r\n\r\n');
    }
  });

  wss.on('connection', (ws: WebSocket, _request: IncomingMessage, kioskId: string) => {
    kioskHubService.register(kioskId, ws);

    // Initial greeting / ack
    try {
      ws.send(
        JSON.stringify({
          type: 'INFO',
          message: `Connected to Central Control Plane stream as ${kioskId}`,
          kioskId,
          timestamp: Math.floor(Date.now() / 1000),
        })
      );
    } catch {
      // Ignore initial write errors if socket immediately dropped
    }

    // Application-level message listener (e.g. JSON PING -> PONG)
    ws.on('message', (data: Buffer | string) => {
      try {
        const parsed = JSON.parse(data.toString());
        if (parsed.type === 'PING') {
          ws.send(
            JSON.stringify({
              type: 'PONG',
              kioskId,
              timestamp: Math.floor(Date.now() / 1000),
            })
          );
        }
      } catch {
        // Ignore non-json frames
      }
    });
  });

  kioskHubService.startHeartbeat();

  return { server, wss, app: customApp };
}
