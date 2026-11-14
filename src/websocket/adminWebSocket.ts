import { Server as HttpServer } from 'http';
import { WebSocketServer, WebSocket } from 'ws';
import jwt from 'jsonwebtoken';
import { env } from '../config/env';
import { logger } from '../config/logger';
import { timingSafeEqualString } from '../utils/idGenerator';

interface AdminWsClient extends WebSocket {
  isAlive: boolean;
  adminEmail?: string;
  subscriptions: Set<string>;
}

class AdminWebSocketGateway {
  private wss: WebSocketServer | null = null;
  private heartbeatInterval: NodeJS.Timeout | null = null;
  private readonly MAX_CLIENTS = 150;

  init(server: HttpServer): void {
    this.wss = new WebSocketServer({ server, path: '/ws/admin' });

    this.wss.on('connection', (ws: AdminWsClient, req) => {
      // 1. Connection DoS Defense
      if (this.wss && this.wss.clients.size > this.MAX_CLIENTS) {
        logger.warn(`Admin WebSocket connection limit reached (${this.MAX_CLIENTS}). Rejecting.`);
        ws.close(1013, 'Try again later: Maximum admin WebSocket connections reached');
        return;
      }

      ws.isAlive = true;
      ws.subscriptions = new Set(['all']);

      // 2. Extract auth token or internal secret
      const url = new URL(req.url || '', `http://${req.headers.host || 'localhost'}`);
      const token = url.searchParams.get('token') || req.headers['sec-websocket-protocol'];
      const secretHeader = req.headers['x-admin-sub-backend-secret'] || url.searchParams.get('secret');

      if (token) {
        try {
          const decoded = jwt.verify(token, env.JWT_SECRET) as any;
          if (decoded.role === 'admin') {
            ws.adminEmail = decoded.email;
          }
        } catch {
          // invalid token
        }
      } else if (secretHeader && timingSafeEqualString(String(secretHeader), env.ADMIN_SUB_BACKEND_SECRET)) {
        ws.adminEmail = env.ADMIN_DEFAULT_EMAIL;
      }

      // 3. Mandatory Authentication Guard in Production
      if (!ws.adminEmail && env.NODE_ENV === 'production') {
        logger.warn('Unauthenticated WebSocket connection rejected in production environment');
        ws.send(JSON.stringify({ type: 'error', message: 'Authentication required for administrative WebSocket stream' }));
        ws.close(1008, 'Policy Violation: Administrative authentication required');
        return;
      }

      logger.info(`Admin WebSocket client connected: ${ws.adminEmail || 'dev-anonymous'}`);

      ws.on('pong', () => {
        ws.isAlive = true;
      });

      ws.on('message', (message: string) => {
        try {
          const data = JSON.parse(message.toString());
          if (data.type === 'ping' || data.type === 'live_ping') {
            ws.send(
              JSON.stringify({
                type: 'pong',
                status: 'live',
                timestamp: Date.now(),
                serverTime: new Date().toISOString(),
                activeClients: this.getConnectedClientsCount(),
                uptimeSeconds: Math.floor(process.uptime()),
              })
            );
          } else if (data.action === 'subscribe' && Array.isArray(data.channels)) {
            data.channels.forEach((c: string) => ws.subscriptions.add(c));
            ws.send(JSON.stringify({ type: 'subscribed', channels: Array.from(ws.subscriptions) }));
          } else if (data.action === 'unsubscribe' && Array.isArray(data.channels)) {
            data.channels.forEach((c: string) => ws.subscriptions.delete(c));
            ws.send(JSON.stringify({ type: 'unsubscribed', channels: Array.from(ws.subscriptions) }));
          }
        } catch {
          // Ignore invalid messages
        }
      });

      ws.on('error', (err) => {
        logger.warn(`Admin WebSocket client error (${ws.adminEmail || 'anonymous'}): ${err.message}`);
      });

      ws.on('close', () => {
        logger.info('Admin WebSocket client disconnected');
      });

      // Send initial welcome & system status
      ws.send(
        JSON.stringify({
          type: 'connected',
          message: 'Connected to Helping Services Admin Real-Time Operations Feed',
          channels: Array.from(ws.subscriptions),
          timestamp: new Date().toISOString(),
        })
      );
    });

    // Heartbeat check every 30 seconds
    this.heartbeatInterval = setInterval(() => {
      if (!this.wss) return;
      this.wss.clients.forEach((client) => {
        const ws = client as AdminWsClient;
        if (!ws.isAlive) {
          return ws.terminate();
        }
        ws.isAlive = false;
        ws.ping();
      });
    }, 30000);

    logger.info('Admin WebSocket Server initialized on path /ws/admin');
  }

  broadcast(eventType: string, payload: any, channel = 'all'): void {
    if (!this.wss) return;

    const message = JSON.stringify({
      type: eventType,
      channel,
      data: payload,
      timestamp: new Date().toISOString(),
    });

    this.wss.clients.forEach((client) => {
      const ws = client as AdminWsClient;
      if (ws.readyState === WebSocket.OPEN) {
        if (ws.subscriptions?.has('all') || ws.subscriptions?.has(channel) || ws.subscriptions?.has(eventType)) {
          try {
            ws.send(message);
          } catch (err: any) {
            logger.warn(`Failed to send WebSocket broadcast to client: ${err.message}`);
          }
        }
      }
    });
  }

  getConnectedClientsCount(): number {
    return this.wss ? this.wss.clients.size : 0;
  }

  close(): void {
    if (this.heartbeatInterval) {
      clearInterval(this.heartbeatInterval);
      this.heartbeatInterval = null;
    }
    if (this.wss) {
      this.wss.close();
      this.wss = null;
    }
  }
}

export const adminWsGateway = new AdminWebSocketGateway();
