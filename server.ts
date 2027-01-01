import express from 'express';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocket, WebSocketServer } from 'ws';
import { LanRoomManager } from './src/server/lanRoom.ts';
import {
  LAN_MAX_PAYLOAD_BYTES,
  LAN_PROTOCOL_VERSION,
  LAN_TICK_RATE_HZ,
  LAN_WS_PATH,
  type LanClientMessage,
  type LanServerMessage,
} from './src/shared/lanProtocol.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

function getLanIpv4Addresses(): string[] {
  const interfaces = os.networkInterfaces();
  const addresses: string[] = [];
  for (const entries of Object.values(interfaces)) {
    if (!entries) continue;
    for (const info of entries) {
      if (info.family === 'IPv4' && !info.internal) {
        addresses.push(info.address);
      }
    }
  }
  return addresses;
}

interface ClientSession {
  ws: WebSocket;
  roomCode: string | null;
  playerId: string | null;
  alive: boolean;
  msgWindowStart: number;
  msgCount: number;
}

function sendJson(ws: WebSocket, msg: LanServerMessage): void {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(msg));
  }
}

async function startServer(): Promise<void> {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '16kb' }));

  const roomManager = new LanRoomManager();

  // Lightweight security headers (compatible with iframe preview)
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  // REST metadata routes for standalone LAN backend discovery (not wired into client game yet)
  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, service: 'fieldline-lan', uptimeSec: Math.round(process.uptime()) });
  });

  app.get('/api/lan/info', (_req, res) => {
    res.json({
      protocolVersion: LAN_PROTOCOL_VERSION,
      wsPath: LAN_WS_PATH,
      port: PORT,
      tickRateHz: LAN_TICK_RATE_HZ,
      activeRooms: roomManager.roomCount(),
      lanAddresses: getLanIpv4Addresses(),
      wiredToClient: false,
    });
  });

  app.get('/api/lan/rooms', (_req, res) => {
    res.json({ rooms: roomManager.listRooms() });
  });

  const server = http.createServer(app);
  const wss = new WebSocketServer({
    server,
    path: LAN_WS_PATH,
    maxPayload: LAN_MAX_PAYLOAD_BYTES,
  });

  const sessions = new Map<WebSocket, ClientSession>();

  const broadcastRoom = (roomCode: string, msg: LanServerMessage, excludeWs?: WebSocket): void => {
    const payload = JSON.stringify(msg);
    for (const session of sessions.values()) {
      if (session.roomCode === roomCode && session.ws !== excludeWs && session.ws.readyState === WebSocket.OPEN) {
        session.ws.send(payload);
      }
    }
  };

  const leaveCurrentRoom = (session: ClientSession): void => {
    if (!session.roomCode || !session.playerId) return;
    const room = roomManager.getRoom(session.roomCode);
    const oldCode = session.roomCode;
    const oldId = session.playerId;
    if (room && room.leave(oldId)) {
      broadcastRoom(oldCode, { type: 'player:left', playerId: oldId }, session.ws);
      roomManager.removeEmptyRoom(oldCode);
    }
    session.roomCode = null;
    session.playerId = null;
  };

  wss.on('connection', (ws) => {
    const session: ClientSession = {
      ws,
      roomCode: null,
      playerId: null,
      alive: true,
      msgWindowStart: Date.now(),
      msgCount: 0,
    };
    sessions.set(ws, session);

    ws.on('pong', () => {
      session.alive = true;
    });

    ws.on('message', (raw) => {
      const now = Date.now();
      if (now - session.msgWindowStart >= 1000) {
        session.msgWindowStart = now;
        session.msgCount = 0;
      }
      session.msgCount += 1;
      if (session.msgCount > 90) {
        sendJson(ws, { type: 'error', code: 'rate_limited', message: 'Too many messages per second.' });
        return;
      }

      let parsed: unknown;
      try {
        parsed = JSON.parse(String(raw));
      } catch {
        sendJson(ws, { type: 'error', code: 'invalid_json', message: 'Malformed JSON payload.' });
        return;
      }
      if (!parsed || typeof parsed !== 'object' || typeof (parsed as LanClientMessage).type !== 'string') {
        sendJson(ws, { type: 'error', code: 'invalid_message', message: 'Invalid message shape.' });
        return;
      }
      const msg = parsed as LanClientMessage;

      if (msg.type === 'ping') {
        sendJson(ws, { type: 'pong', ts: Number(msg.ts) || 0, serverTime: now });
        return;
      }

      if (msg.type === 'room:join') {
        const roomRes = roomManager.getOrCreateRoom(msg.roomCode);
        if (!roomRes.ok) {
          sendJson(ws, { type: 'error', code: roomRes.code, message: roomRes.message });
          return;
        }
        if (session.roomCode && session.roomCode !== roomRes.room.roomCode) {
          leaveCurrentRoom(session);
        }
        const joinRes = roomRes.room.join(msg.name, msg.playerId);
        if (!joinRes.ok) {
          sendJson(ws, { type: 'error', code: joinRes.code, message: joinRes.message });
          return;
        }
        session.roomCode = roomRes.room.roomCode;
        session.playerId = joinRes.player.id;

        sendJson(ws, {
          type: 'room:joined',
          protocolVersion: LAN_PROTOCOL_VERSION,
          roomCode: roomRes.room.roomCode,
          selfId: joinRes.player.id,
          tickRateHz: LAN_TICK_RATE_HZ,
          players: roomRes.room.getSnapshot(),
        });

        if (!joinRes.existed) {
          broadcastRoom(
            roomRes.room.roomCode,
            { type: 'player:joined', player: joinRes.player },
            ws
          );
        }
        return;
      }

      if (msg.type === 'room:leave') {
        leaveCurrentRoom(session);
        return;
      }

      if (!session.roomCode || !session.playerId) {
        sendJson(ws, { type: 'error', code: 'not_in_room', message: 'Join a LAN room first.' });
        return;
      }

      const room = roomManager.getRoom(session.roomCode);
      if (!room) return;

      if (msg.type === 'player:input') {
        room.applyInput(session.playerId, msg, now);
      } else if (msg.type === 'player:shoot') {
        const outcome = room.applyShot(session.playerId, msg.targetId, msg.zone, now);
        if (!outcome.accepted) return;
        broadcastRoom(
          session.roomCode,
          {
            type: 'player:shot',
            shooterId: session.playerId,
            origin: {
              x: Number(msg.origin?.x) || 0,
              y: Number(msg.origin?.y) || 0,
              z: Number(msg.origin?.z) || 0,
            },
            dir: {
              x: Number(msg.dir?.x) || 0,
              y: Number(msg.dir?.y) || 0,
              z: Number(msg.dir?.z) || -1,
            },
          },
          ws
        );
        if (outcome.hit) {
          broadcastRoom(session.roomCode, { type: 'hit:confirmed', ...outcome.hit });
        }
      }
    });

    ws.on('close', () => {
      leaveCurrentRoom(session);
      sessions.delete(ws);
    });

    ws.on('error', () => {
      leaveCurrentRoom(session);
      sessions.delete(ws);
    });
  });

  // Authoritative 20Hz snapshot broadcast + respawn tick
  const tickIntervalMs = Math.round(1000 / LAN_TICK_RATE_HZ);
  const tickTimer = setInterval(() => {
    const dt = tickIntervalMs / 1000;
    const now = Date.now();
    for (const room of roomManager.allRooms()) {
      if (room.size() === 0) continue;
      const respawned = room.tick(dt);
      for (const p of respawned) {
        broadcastRoom(room.roomCode, { type: 'player:respawned', player: p });
      }
      broadcastRoom(room.roomCode, {
        type: 'snapshot',
        serverTime: now,
        players: room.getSnapshot(),
      });
    }
  }, tickIntervalMs);

  // Dead-socket heartbeat sweep
  const pingTimer = setInterval(() => {
    for (const session of sessions.values()) {
      if (!session.alive) {
        session.ws.terminate();
        continue;
      }
      session.alive = false;
      session.ws.ping();
    }
  }, 15_000);

  // Mount Vite middleware in dev, or serve static dist/ in production
  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    const ips = getLanIpv4Addresses();
    console.log(`[Fieldline LAN] HTTP + WS listening on http://0.0.0.0:${PORT} (ws: ${LAN_WS_PATH})`);
    if (ips.length > 0) {
      console.log(`[Fieldline LAN] Local addresses: ${ips.map((ip) => `http://${ip}:${PORT}`).join(', ')}`);
    }
  });

  const shutdown = () => {
    clearInterval(tickTimer);
    clearInterval(pingTimer);
    wss.close();
    server.close(() => process.exit(0));
  };
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}

void startServer();
