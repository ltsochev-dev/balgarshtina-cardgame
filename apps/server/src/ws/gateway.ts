import {
  playerTokenSchema,
  roomCodeInputSchema,
  WS_CLOSE,
  WS_PATH,
  wsWatchQuerySchema,
} from '@balgarshtina/protocol';
import type { FastifyBaseLogger, FastifyInstance } from 'fastify';
import type { RawData, WebSocket } from 'ws';
import type { RoomManager, WatcherConnection } from '../rooms';
import type { Heartbeat } from './heartbeat';

export interface GatewayOptions {
  manager: RoomManager;
  heartbeat: Heartbeat;
}

export function registerGateway(app: FastifyInstance, { manager, heartbeat }: GatewayOptions) {
  app.get(WS_PATH, { websocket: true }, (socket, request) => {
    const query = request.query as Record<string, unknown>;
    const code = roomCodeInputSchema.safeParse(query.room);
    const room = code.success ? manager.get(code.data) : undefined;
    if (!room) {
      socket.close(WS_CLOSE.ROOM_NOT_FOUND, 'room not found');
      return;
    }
    if (query.watch !== undefined) {
      if (!wsWatchQuerySchema.safeParse(query).success) {
        socket.close(WS_CLOSE.UNAUTHORIZED, 'unauthorized');
        return;
      }
      heartbeat.track(socket);
      attach(socket, room.watch(socket), request.log);
      return;
    }
    const token = playerTokenSchema.safeParse(query.token);
    if (!token.success) {
      socket.close(WS_CLOSE.UNAUTHORIZED, 'unauthorized');
      return;
    }

    heartbeat.track(socket);
    attach(socket, room.connect(token.data, socket), request.log);
  });
}

/**
 * Listeners go on before `connect` resolves, because the room's queue may still be busy: messages
 * that arrive meanwhile are held back, and a close that arrives meanwhile is passed on afterwards.
 */
function attach(
  socket: WebSocket,
  connecting: Promise<WatcherConnection | null>,
  log: FastifyBaseLogger,
) {
  let connection: WatcherConnection | null = null;
  let closed = false;
  const early: string[] = [];
  const forward = (task: Promise<void>) => {
    task.catch((err: unknown) => log.error({ err }, 'WebSocket message handling failed'));
  };

  socket.on('message', (data) => {
    const raw = rawDataToString(data);
    if (connection) forward(connection.receive(raw));
    else early.push(raw);
  });
  socket.on('close', () => {
    closed = true;
    if (connection) forward(connection.disconnect());
  });
  socket.on('error', (err) => log.warn({ err }, 'WebSocket error'));

  connecting.then(
    (result) => {
      if (!result) return;
      connection = result;
      for (const raw of early.splice(0)) forward(result.receive(raw));
      if (closed) forward(result.disconnect());
    },
    (err: unknown) => {
      log.error({ err }, 'Connecting to the room failed');
      socket.close(1011, 'internal error');
    },
  );
}

function rawDataToString(data: RawData): string {
  if (Buffer.isBuffer(data)) return data.toString('utf8');
  if (Array.isArray(data)) return Buffer.concat(data).toString('utf8');
  return Buffer.from(data).toString('utf8');
}
