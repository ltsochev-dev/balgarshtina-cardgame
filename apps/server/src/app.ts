import { resolve } from 'node:path';
import { healthResponseSchema, MAX_CLIENT_MESSAGE_LENGTH } from '@balgarshtina/protocol';
import rateLimit from '@fastify/rate-limit';
import websocket from '@fastify/websocket';
import Fastify, { type FastifyRequest } from 'fastify';
import {
  serializerCompiler,
  validatorCompiler,
  type ZodTypeProvider,
} from 'fastify-type-provider-zod';
import { registerAdmin } from './admin';
import { PostgresCardRequests } from './cards/card-requests';
import { CardCatalog } from './cards/catalog';
import { createDatabase } from './db/client';
import { runMigrations } from './db/migrate';
import { PostgresGameHistory } from './db/postgres-game-history';
import { PostgresSnapshotStore } from './db/postgres-snapshot-store';
import type { Env } from './env';
import { type CardReloadResult, cardReloadRoutes } from './http/card-reload';
import { cardRequestRoutes } from './http/card-requests';
import { registerErrorHandler } from './http/errors';
import { registerPackSchema } from './http/pack-schema';
import { packRoutes } from './http/packs';
import { roomRoutes } from './http/rooms';
import { hasWebClient, registerWebClient } from './http/web-client';
import { RoomManager } from './rooms';
import { registerGateway } from './ws/gateway';
import { Heartbeat } from './ws/heartbeat';

/** apps/web/dist, both from src/app.ts (tsx) and from the dist/index.js bundle: both are one level below apps/server. */
export const DEFAULT_WEB_DIST_DIR = resolve(import.meta.dirname, '../../web/dist');

/** A UTF-8 character takes up to 4 bytes; the exact character limit is checked when parsing. */
export const WS_MAX_PAYLOAD_BYTES = MAX_CLIENT_MESSAGE_LENGTH * 4;
const WS_GOING_AWAY = 1001;

export function redactPlayerToken(url: string): string {
  return url.replace(/([?&]token=)[^&]*/g, '$1[redacted]');
}

function serializeRequest(request: FastifyRequest) {
  return {
    method: request.method,
    url: redactPlayerToken(request.url),
    host: request.host,
    remoteAddress: request.ip,
  };
}

export async function buildApp(env: Env) {
  const app = Fastify({
    logger: { level: env.LOG_LEVEL, serializers: { req: serializeRequest } },
    trustProxy: env.TRUST_PROXY,
  }).withTypeProvider<ZodTypeProvider>();
  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);
  registerErrorHandler(app);

  const database = createDatabase(env.DATABASE_URL, (err) =>
    app.log.error({ err }, 'idle database connection failed'),
  );
  let cardCatalog: CardCatalog;
  try {
    await runMigrations(database.db);
    app.log.info('database migrations are up to date');
    cardCatalog = await CardCatalog.load(database.db, app.log);
  } catch (err) {
    await database.close();
    throw err;
  }

  const manager = new RoomManager({
    cards: cardCatalog,
    store: new PostgresSnapshotStore(database.db),
    history: new PostgresGameHistory(database.db),
    log: app.log,
  });
  await manager.restore();
  manager.start();
  const reloadCards = async (): Promise<CardReloadResult> => {
    await cardCatalog.reload();
    return { rooms: await manager.refreshCards() };
  };
  const heartbeat = new Heartbeat();
  heartbeat.start();
  app.addHook('onClose', async () => {
    heartbeat.stop();
    await manager.shutdown();
    await database.close();
  });

  await app.register(rateLimit, { global: false });
  await app.register(websocket, {
    options: { maxPayload: WS_MAX_PAYLOAD_BYTES },
    // Clients reconnect after 1001, so a restart only costs them a short blip.
    preClose(done) {
      for (const client of this.websocketServer.clients) client.close(WS_GOING_AWAY, 'restarting');
      this.websocketServer.close(() => done());
    },
  });

  app.get('/healthz', { schema: { response: { 200: healthResponseSchema } } }, async () => ({
    ok: true as const,
  }));
  registerPackSchema(app);
  await app.register(roomRoutes, { prefix: '/api', manager });
  await app.register(packRoutes, { prefix: '/api', packs: cardCatalog });
  await app.register(cardRequestRoutes, {
    prefix: '/api',
    requests: new PostgresCardRequests(database.db, cardCatalog),
  });
  if (env.CARD_RELOAD_TOKEN) {
    await app.register(cardReloadRoutes, {
      prefix: '/api',
      token: env.CARD_RELOAD_TOKEN,
      reload: reloadCards,
    });
  }
  registerGateway(app, { manager, heartbeat });

  if (env.ADMIN_COOKIE_SECRET) {
    await registerAdmin(app, {
      databaseUrl: env.DATABASE_URL,
      cookieSecret: env.ADMIN_COOKIE_SECRET,
      db: database.db,
      manager,
      reloadCatalog: async () => {
        await reloadCards();
      },
      watchComponents: env.NODE_ENV === 'development',
    });
  } else {
    app.log.info('ADMIN_COOKIE_SECRET is not set; /admin is off');
  }

  const webRoot = env.WEB_DIST_DIR ?? DEFAULT_WEB_DIST_DIR;
  if (hasWebClient(webRoot)) {
    await registerWebClient(app, webRoot);
  } else {
    app.log.info({ webRoot }, 'no web client build found; serving the API only');
  }

  return app;
}
