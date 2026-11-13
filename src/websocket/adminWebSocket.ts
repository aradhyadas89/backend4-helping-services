import { Server as HttpServer } from 'http';
import { WebSocketServer, WebSocket } from 'ws';
import jwt from 'jsonwebtoken';
import { env } from '../config/env';
import { logger } from '../config/logger';

interface AdminWsClient extends WebSocket {
  isAlive: boolean;
  adminEmail?: string;
}

class AdminWebSocketGateway {
  private wss: WebSocketServer | null = null;
  private heartbeatInterval: NodeJS.Timeout | null = null;

  init(server: HttpServer): void {
    this.wss = new WebSocketServer({ server, path: '/ws/admin' });

    this.wss.on('connection', (ws: AdminWsClient, req) => {
      ws.isAlive = true;

      // Extract auth token from query params or header
      const url = new URL(req.url || '', `http://${req.headers.host || 'localhost'}`);
      const token = url.searchParams.get('token') || req.headers['sec-websocket-protocol'];

      if (token) {
        try {
          const decoded = jwt.verify(token, env.JWT_SECRET) as any;
          if (decoded.role === 'admin') {
            ws.adminEmail = decoded.email;
          }
        } catch {
          // Allow connection in dev/intranet or tag as unauthenticated viewer
        }
      }

      logger.info(`Admin WebSocket client connected: ${ws.adminEmail || 'anonymous'}`);

      ws.on('pong', () => {
        ws.isAlive = true;
      });

      ws.on('message', (message: string) => {
        try {
          const data = JSON.parse(message.toString());
          if (data.type === 'ping') {
            ws.send(JSON.stringify({ type: 'pong', timestamp: Date.now() }));
          }
        } catch {
          // Ignore invalid messages
        }
      });

      ws.on('close', () => {
        logger.info('Admin WebSocket client disconnected');
      });

      // Send initial welcome & system status
      ws.send(
        JSON.stringify({
          type: 'connected',
          message: 'Connected to Helping Services Admin Real-Time Feed',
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

  broadcast(eventType: string, payload: any): void {
    if (!this.wss) return;

    const message = JSON.stringify({
      type: eventType,
      data: payload,
      timestamp: new Date().toISOString(),
    });

    this.wss.clients.forEach((client) => {
      if (client.readyState === WebSocket.OPEN) {
        client.send(message);
      }
    });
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
