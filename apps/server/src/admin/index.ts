import AdminJSFastify from '@adminjs/fastify';
import { Adapter, Database as SqlDatabase, Resource as SqlResource } from '@adminjs/sql';
import AdminJS from 'adminjs';
import type { FastifyInstance, onRequestHookHandler } from 'fastify';
import { importPack } from '../cards/pack-import';
import type { Database } from '../db/client';
import type { RoomManager } from '../rooms';
import { authenticateAdmin } from './authenticate';
import { cardStatsHandler } from './card-stats';
import { Components } from './component-loader';
import { liveRoomsHandler } from './live-rooms';
import { ADMIN_ROOT_PATH, baseAdminOptions } from './options';
import { PACK_IMPORT_BODY_LIMIT_BYTES, packImportHandler } from './pack-import-page';
import { PostgresCardStats } from './postgres-card-stats';
import { adminResources } from './resources';

AdminJS.registerAdapter({ Database: SqlDatabase, Resource: SqlResource });

export const ADMIN_LOGIN_RATE_LIMIT = { max: 10, timeWindow: '15 minutes' };
const SESSION_MAX_AGE_MS = 12 * 60 * 60 * 1000;
/** Pages post to this route; "Импорт на тесте" sends a whole pack file, over Fastify's 1 MiB default. */
const PAGE_API_PATH = `${ADMIN_ROOT_PATH}/api/pages/:pageName`;

export interface AdminDeps {
  databaseUrl: string;
  cookieSecret: string;
  db: Database;
  manager: RoomManager;
  reloadCatalog: () => Promise<void>;
  /** Bundles the custom components on change; only for `pnpm dev`. */
  watchComponents: boolean;
}

function databaseNameOf(databaseUrl: string): string {
  const name = decodeURIComponent(new URL(databaseUrl).pathname.slice(1));
  if (!name) throw new Error('DATABASE_URL names no database, which @adminjs/sql needs');
  return name;
}

/**
 * Serves AdminJS at /admin. `@adminjs/sql` opens its own small knex pool, closed with the app.
 * The admin lives in its own plugin scope, so its cookie, session, form and multipart parsers do not
 * reach the game API.
 */
export async function registerAdmin(app: FastifyInstance, deps: AdminDeps): Promise<void> {
  const tables = await new Adapter('postgresql', {
    connectionString: deps.databaseUrl,
    database: databaseNameOf(deps.databaseUrl),
  }).init();
  const knex = tables.table('packs').knex;
  app.addHook('onClose', async () => {
    await knex.destroy();
  });

  const admin = new AdminJS({
    ...baseAdminOptions,
    resources: adminResources({
      tables,
      db: deps.db,
      reloadCatalog: deps.reloadCatalog,
      log: app.log,
    }),
    dashboard: { component: Components.Dashboard },
    pages: {
      liveRooms: {
        component: Components.LiveRooms,
        icon: 'Activity',
        handler: liveRoomsHandler(deps.manager),
      },
      cardStats: {
        component: Components.CardStats,
        icon: 'BarChart2',
        handler: cardStatsHandler(new PostgresCardStats(deps.db)),
      },
      packImport: {
        component: Components.PackImport,
        icon: 'Upload',
        handler: packImportHandler(
          {
            importPack: (file, options) => importPack(deps.db, file, options),
            reloadCatalog: deps.reloadCatalog,
          },
          app.log,
        ),
      },
    },
    locale: {
      language: 'en',
      translations: {
        en: {
          labels: {
            packs: 'Тестета',
            cards: 'Карти',
            card_locales: 'Преводи на карти',
            pack_locales: 'Преводи на тестета',
            card_requests: 'Предложения',
            admin_users: 'Админи',
            liveRooms: 'Игри на живо',
            games: 'Игри',
            game_players: 'Играчи',
            rounds: 'Рундове',
            plays: 'Изиграни карти',
          },
          actions: { approve: 'Одобри', reject: 'Отхвърли', exportPack: 'Експорт' },
          pages: {
            liveRooms: 'Игри на живо',
            cardStats: 'Статистика на картите',
            packImport: 'Импорт на тесте',
          },
          properties: {
            pack_id: 'Тесте',
            card_id: 'Карта',
            type: 'Вид',
            text: 'Текст',
            pick: 'pick (празни места)',
            draw: 'draw',
            nsfw: '18+',
            active: 'Активна',
            slug: 'slug',
            name: 'Име',
            description: 'Описание',
            is_official: 'Официално',
            sort_order: 'Подредба',
            locale: 'Език',
            author_name: 'Автор',
            status: 'Статус',
            review_note: 'Бележка',
            reviewed_by: 'Прегледал',
            reviewed_at: 'Прегледано на',
            created_at: 'Създадено на',
            email: 'Имейл',
            password: 'Парола',
            room_code: 'Стая',
            settings: 'Настройки',
            end_reason: 'Причина за края',
            started_at: 'Начало',
            ended_at: 'Край',
            game_id: 'Игра',
            player_id: 'Играч (id в играта)',
            nickname: 'Име',
            score: 'Точки',
            is_winner: 'Победител',
            left_early: 'Напуснал преди края',
            number: 'Рунд №',
            mode: 'Режим',
            judge_id: 'Съдия',
            prompt_card_id: 'Въпрос',
            winner_id: 'Спечелил',
            round_id: 'Рунд',
            game_player_id: 'Играч',
            card_ids: 'Карти',
            won: 'Спечели',
            votes: 'Гласове',
            import_id: 'id във файла',
          },
        },
      },
    },
  });
  if (deps.watchComponents) await admin.watch();

  await app.register(async (scope) => {
    const limitLogins: onRequestHookHandler = scope.rateLimit(ADMIN_LOGIN_RATE_LIMIT);
    scope.addHook('onRoute', (route) => {
      if (route.url === baseAdminOptions.loginPath && route.method === 'POST') {
        route.onRequest = [route.onRequest ?? [], limitLogins].flat();
      }
      if (route.url === PAGE_API_PATH && route.method === 'POST') {
        route.bodyLimit = PACK_IMPORT_BODY_LIMIT_BYTES;
      }
    });
    await AdminJSFastify.buildAuthenticatedRouter(
      admin,
      {
        authenticate: (email, password) => authenticateAdmin(deps.db, email, password),
        cookieName: 'balgarshtina_admin',
        cookiePassword: deps.cookieSecret,
      },
      scope,
      {
        secret: deps.cookieSecret,
        saveUninitialized: false,
        cookie: {
          path: ADMIN_ROOT_PATH,
          httpOnly: true,
          sameSite: 'lax',
          secure: 'auto',
          maxAge: SESSION_MAX_AGE_MS,
        },
      },
    );
  });
}
