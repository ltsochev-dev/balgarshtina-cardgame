import { countBlanks, type GameMode, normalizeCardText } from '@balgarshtina/protocol';
import {
  type ActionContext,
  type ActionRequest,
  type ActionResponse,
  type After,
  type Before,
  type CurrentAdmin,
  type ResourceWithOptions,
  ValidationError,
  type ViewHelpers,
} from 'adminjs';
import { asc, count, eq } from 'drizzle-orm';
import { exportPack } from '../cards/pack-export';
import type { Database } from '../db/client';
import {
  cardRequestStatuses,
  cards,
  cardTypes,
  gameEndReasons,
  gameModes,
  packs,
} from '../db/schema';
import { type CardFieldErrors, prepareCardFields } from './card-fields';
import { approveCardRequest, type ReviewError, rejectCardRequest } from './card-request-review';
import { Components } from './component-loader';
import { hashPassword, MIN_ADMIN_PASSWORD_LENGTH } from './password';

const GAME_MODE_LABELS: Record<GameMode, string> = { judge: 'Със съдия', vote: 'Всички гласуват' };

/** The tables `@adminjs/sql` read from the database; each one is an AdminJS resource. */
export interface AdminTables {
  table(name: string): unknown;
}

export interface AdminLogger {
  error(details: object, message: string): void;
}

export interface ResourceDeps {
  tables: AdminTables;
  db: Database;
  reloadCatalog: () => Promise<void>;
  log: AdminLogger;
}

const content = { name: 'Съдържание', icon: 'Book' };
const access = { name: 'Достъп', icon: 'Lock' };
const history = { name: 'История', icon: 'Archive' };

const READ_ONLY = {
  new: { isAccessible: false },
  edit: { isAccessible: false },
  delete: { isAccessible: false },
  bulkDelete: { isAccessible: false },
};

const PENDING_SEARCH = '?filters.status=pending';

/** Columns with a database default: AdminJS marks every NOT NULL column required, defaults or not. */
const OPTIONAL = { isRequired: false };

type Payload = Record<string, unknown>;

function payloadOf(request: ActionRequest): Payload {
  return (request.payload ?? {}) as Payload;
}

function isTrue(value: unknown): boolean {
  return value === true || value === 'true';
}

function fieldErrors(errors: Partial<Record<string, string>>): ValidationError {
  const propertyErrors = Object.fromEntries(
    Object.entries(errors).map(([field, message]) => [field, { message: message ?? '' }]),
  );
  return new ValidationError(propertyErrors, { message: 'Поправете грешките във формата' });
}

function onlyOnSubmit(
  hook: (request: ActionRequest, context: ActionContext) => Promise<ActionRequest>,
): Before {
  return (request, context) => (request.method === 'post' ? hook(request, context) : request);
}

function reloadCatalogAfter({ reloadCatalog, log }: ResourceDeps): After<ActionResponse> {
  return async (response) => {
    try {
      await reloadCatalog();
    } catch (err) {
      log.error({ err }, 'reloading the card catalog after an admin edit failed');
    }
    return response;
  };
}

function reloadingActions(deps: ResourceDeps, before?: Before) {
  const after = reloadCatalogAfter(deps);
  const withBefore = before ? { before } : {};
  return {
    new: { ...withBefore, after },
    edit: { ...withBefore, after },
    delete: { after },
    bulkDelete: { after },
  };
}

const validateCard = onlyOnSubmit(async (request, context) => {
  const payload = payloadOf(request);
  const prepared = prepareCardFields({
    type: payload.type,
    text: payload.text,
    draw: payload.draw,
  });
  if (!prepared.ok) throw fieldErrors(prepared.errors);
  // The form starts with "active" unticked; a new card is active unless someone unticks it on purpose.
  const active =
    context.action.name === 'new' && payload.active === undefined ? { active: true } : {};
  return { ...request, payload: { ...payload, ...active, ...prepared.fields } };
});

function validateTranslation(db: Database): Before {
  return onlyOnSubmit(async (request) => {
    const payload = payloadOf(request);
    const text = typeof payload.text === 'string' ? normalizeCardText(payload.text) : '';
    if (text === '') throw fieldErrors({ text: 'Текстът е празен' });
    const [card] = await db
      .select({ pick: cards.pick })
      .from(cards)
      .where(eq(cards.id, Number(payload.card_id)));
    if (!card) throw fieldErrors({ card_id: 'Изберете карта' });
    const blanks = countBlanks(text);
    if (blanks !== (card.pick ?? 0)) {
      throw fieldErrors({
        text: `Преводът трябва да има ${card.pick ?? 0} празни места ___ като картата, а има ${blanks}`,
      });
    }
    return { ...request, payload: { ...payload, text } };
  });
}

function refuseDeletingPackWithCards(db: Database): Before {
  return async (request, context) => {
    if (request.method !== 'post' || !context.record) return request;
    const [row] = await db
      .select({ cards: count() })
      .from(cards)
      .where(eq(cards.packId, Number(context.record.id())));
    if (row && row.cards > 0) {
      throw new ValidationError(
        {},
        {
          message: `Тестето има ${row.cards} карти. Махнете active на картите вместо да триете тестето.`,
        },
      );
    }
    return request;
  };
}

const hashAdminPassword: Before = onlyOnSubmit(async (request, context) => {
  const { password, ...payload } = payloadOf(request);
  const isNew = context.action.name === 'new';
  if (typeof payload.email === 'string') payload.email = payload.email.trim().toLowerCase();
  if (typeof password === 'string' && password !== '') {
    if (password.length < MIN_ADMIN_PASSWORD_LENGTH) {
      throw fieldErrors({ password: `Поне ${MIN_ADMIN_PASSWORD_LENGTH} знака` });
    }
    payload.password_hash = await hashPassword(password);
  } else if (isNew) {
    throw fieldErrors({ password: 'Въведете парола' });
  }
  return { ...request, payload };
});

function refuseDeletingYourself(): Before {
  return async (request, context) => {
    if (
      request.method === 'post' &&
      String(context.record?.id()) === String(context.currentAdmin?.id)
    ) {
      throw new ValidationError({}, { message: 'Не можете да изтриете собствения си акаунт' });
    }
    return request;
  };
}

function pendingListUrl(h: ViewHelpers): string {
  return h.resourceActionUrl({
    resourceId: 'card_requests',
    actionName: 'list',
    search: PENDING_SEARCH,
  });
}

function adminIdOf(currentAdmin: CurrentAdmin | undefined): number {
  const id = Number(currentAdmin?.id);
  if (!Number.isInteger(id)) throw new Error('The admin session has no admin id');
  return id;
}

const REVIEW_ERRORS: Record<ReviewError | 'INVALID_CARD', string> = {
  NOT_PENDING: 'Предложението вече е прегледано',
  PACK_NOT_FOUND: 'Тестето не съществува',
  INVALID_CARD: 'Поправете грешките във формата',
};

function isPending({ record }: ActionContext): boolean {
  return record?.param('status') === 'pending';
}

function packOptions(db: Database) {
  return db
    .select({ value: packs.id, name: packs.name, slug: packs.slug })
    .from(packs)
    .orderBy(asc(packs.sortOrder), asc(packs.id))
    .then((rows) => rows.map(({ value, name, slug }) => ({ value, label: `${name} (${slug})` })));
}

function schemaUrlOf(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  try {
    return new URL(value).href;
  } catch {
    return undefined;
  }
}

/** Writes the pack as a `.pack.json`; the browser sends the schema URL, since it knows the site's origin. */
function exportPackAction(db: Database) {
  return {
    actionType: 'record' as const,
    icon: 'Download',
    component: Components.PackExport,
    handler: async (request: ActionRequest, _response: unknown, context: ActionContext) => {
      const { currentAdmin, record } = context;
      if (!record) throw new Error('exportPack needs a record');
      if (request.method !== 'post') return { record: record.toJSON(currentAdmin) };
      const file = await exportPack(db, String(record.param('slug')), {
        schemaUrl: schemaUrlOf(payloadOf(request).schemaUrl),
      });
      return file
        ? { record: record.toJSON(currentAdmin), file }
        : {
            record: record.toJSON(currentAdmin),
            notice: { message: 'Тестето не съществува', type: 'error' as const },
          };
    },
  };
}

function cardRequestResource(deps: ResourceDeps): ResourceWithOptions {
  const { db, tables } = deps;
  const reload = reloadCatalogAfter(deps);
  return {
    resource: tables.table('card_requests'),
    options: {
      navigation: content,
      href: ({ h }) => pendingListUrl(h),
      sort: { sortBy: 'created_at', direction: 'asc' },
      listProperties: ['id', 'type', 'text', 'nsfw', 'author_name', 'status', 'created_at'],
      filterProperties: ['type', 'text', 'nsfw', 'author_name', 'status', 'created_at'],
      showProperties: [
        'id',
        'type',
        'pick',
        'text',
        'nsfw',
        'author_name',
        'locale',
        'status',
        'review_note',
        'card_id',
        'reviewed_by',
        'reviewed_at',
        'created_at',
      ],
      properties: {
        text: { type: 'textarea' },
        type: { availableValues: cardTypes.map((value) => ({ value, label: value })) },
        status: { availableValues: cardRequestStatuses.map((value) => ({ value, label: value })) },
      },
      actions: {
        new: { isAccessible: false },
        edit: { isAccessible: false },
        approve: {
          actionType: 'record',
          icon: 'Check',
          component: Components.ReviewCardRequest,
          isAccessible: isPending,
          handler: async (request, _response, context) => {
            const { currentAdmin, h } = context;
            const record = context.record;
            if (!record) throw new Error('approve needs a record');
            if (request.method !== 'post') {
              return { record: record.toJSON(currentAdmin), packs: await packOptions(db) };
            }
            const payload = payloadOf(request);
            const result = await approveCardRequest(db, {
              requestId: Number(record.id()),
              adminId: adminIdOf(currentAdmin),
              packId: Number(payload.packId),
              text: typeof payload.text === 'string' ? payload.text : '',
              draw: payload.draw,
              nsfw: isTrue(payload.nsfw),
            });
            if (!result.ok) {
              const errors: CardFieldErrors | { packId: string } =
                result.error === 'INVALID_CARD'
                  ? result.fields
                  : result.error === 'PACK_NOT_FOUND'
                    ? { packId: REVIEW_ERRORS.PACK_NOT_FOUND }
                    : {};
              return {
                record: record.toJSON(currentAdmin),
                errors,
                notice: { message: REVIEW_ERRORS[result.error], type: 'error' },
              };
            }
            await reload({}, request, context);
            return {
              record: record.toJSON(currentAdmin),
              redirectUrl: pendingListUrl(h),
              notice: { message: `Картата е добавена (#${result.cardId})`, type: 'success' },
            };
          },
        },
        reject: {
          actionType: 'record',
          icon: 'X',
          variant: 'danger',
          component: Components.ReviewCardRequest,
          isAccessible: isPending,
          handler: async (request, _response, context) => {
            const { currentAdmin, h } = context;
            const record = context.record;
            if (!record) throw new Error('reject needs a record');
            if (request.method !== 'post') return { record: record.toJSON(currentAdmin) };
            const note = payloadOf(request).note;
            const result = await rejectCardRequest(db, {
              requestId: Number(record.id()),
              adminId: adminIdOf(currentAdmin),
              note: typeof note === 'string' ? note : null,
            });
            if (!result.ok) {
              return {
                record: record.toJSON(currentAdmin),
                notice: { message: REVIEW_ERRORS[result.error], type: 'error' },
              };
            }
            return {
              record: record.toJSON(currentAdmin),
              redirectUrl: pendingListUrl(h),
              notice: { message: 'Предложението е отхвърлено', type: 'success' },
            };
          },
        },
      },
    },
  };
}

/** Finished games are written only by the server; the admin reads them. */
function historyResources(tables: AdminTables): ResourceWithOptions[] {
  return [
    {
      resource: tables.table('games'),
      options: {
        navigation: history,
        sort: { sortBy: 'ended_at', direction: 'desc' },
        listProperties: ['id', 'room_code', 'locale', 'end_reason', 'started_at', 'ended_at'],
        filterProperties: ['room_code', 'locale', 'end_reason', 'started_at', 'ended_at'],
        properties: {
          end_reason: {
            availableValues: gameEndReasons.map((value) => ({ value, label: value })),
          },
          settings: { type: 'key-value', isVisible: { list: false, show: true, filter: false } },
        },
        actions: READ_ONLY,
      },
    },
    {
      resource: tables.table('game_players'),
      options: {
        navigation: history,
        sort: { sortBy: 'id', direction: 'desc' },
        listProperties: ['id', 'game_id', 'nickname', 'score', 'is_winner', 'left_early'],
        filterProperties: ['game_id', 'nickname', 'is_winner', 'left_early'],
        properties: { nickname: { isTitle: true } },
        actions: READ_ONLY,
      },
    },
    {
      resource: tables.table('rounds'),
      options: {
        navigation: history,
        sort: { sortBy: 'id', direction: 'desc' },
        listProperties: [
          'id',
          'game_id',
          'number',
          'mode',
          'judge_id',
          'prompt_card_id',
          'winner_id',
        ],
        filterProperties: ['game_id', 'mode', 'prompt_card_id', 'judge_id', 'winner_id'],
        properties: {
          prompt_card_id: { reference: 'cards' },
          mode: {
            availableValues: gameModes.map((value) => ({ value, label: GAME_MODE_LABELS[value] })),
          },
        },
        actions: READ_ONLY,
      },
    },
    {
      resource: tables.table('plays'),
      options: {
        navigation: history,
        sort: { sortBy: 'id', direction: 'desc' },
        listProperties: ['id', 'round_id', 'game_player_id', 'card_ids', 'won', 'votes'],
        filterProperties: ['round_id', 'game_player_id', 'won'],
        properties: { card_ids: { reference: 'cards', isArray: true } },
        actions: READ_ONLY,
      },
    },
  ];
}

export function adminResources(deps: ResourceDeps): ResourceWithOptions[] {
  const { tables, db } = deps;
  return [
    {
      resource: tables.table('packs'),
      options: {
        navigation: content,
        sort: { sortBy: 'sort_order', direction: 'asc' },
        listProperties: ['id', 'slug', 'name', 'nsfw', 'is_official', 'sort_order'],
        properties: {
          description: { type: 'textarea' },
          owner_id: { isVisible: false },
          is_official: OPTIONAL,
          nsfw: OPTIONAL,
          sort_order: OPTIONAL,
          created_at: { isVisible: { list: false, show: true, edit: false, filter: false } },
        },
        actions: {
          ...reloadingActions(deps),
          delete: { before: refuseDeletingPackWithCards(db), after: reloadCatalogAfter(deps) },
          bulkDelete: { isAccessible: false },
          exportPack: exportPackAction(db),
        },
      },
    },
    {
      resource: tables.table('cards'),
      options: {
        navigation: content,
        sort: { sortBy: 'id', direction: 'desc' },
        listProperties: ['id', 'pack_id', 'type', 'pick', 'text', 'nsfw', 'active'],
        filterProperties: ['pack_id', 'type', 'pick', 'text', 'nsfw', 'active', 'import_id'],
        editProperties: ['pack_id', 'type', 'text', 'draw', 'nsfw', 'active'],
        properties: {
          text: {
            type: 'textarea',
            description: 'Празните места са ___ (три или повече долни черти); pick се брои от тях.',
          },
          type: { availableValues: cardTypes.map((value) => ({ value, label: value })) },
          draw: {
            ...OPTIONAL,
            description: 'Само за въпроси: колко допълнителни карти се раздават преди хода.',
          },
          nsfw: OPTIONAL,
          active: OPTIONAL,
          import_id: {
            isVisible: { list: false, show: true, edit: false, filter: true },
            description: 'id на картата във файла на тестето; празно за карти, създадени тук.',
          },
          created_at: { isVisible: { list: false, show: true, edit: false, filter: false } },
        },
        actions: reloadingActions(deps, validateCard),
      },
    },
    {
      resource: tables.table('card_locales'),
      options: {
        navigation: content,
        listProperties: ['id', 'card_id', 'locale', 'text'],
        properties: {
          text: { type: 'textarea', description: 'Толкова празни места ___, колкото има картата.' },
          locale: { availableValues: [{ value: 'en', label: 'en' }] },
        },
        actions: reloadingActions(deps, validateTranslation(db)),
      },
    },
    {
      resource: tables.table('pack_locales'),
      options: {
        navigation: content,
        listProperties: ['id', 'pack_id', 'locale', 'name'],
        properties: {
          description: { type: 'textarea' },
          locale: { availableValues: [{ value: 'en', label: 'en' }] },
        },
        actions: reloadingActions(deps),
      },
    },
    cardRequestResource(deps),
    {
      resource: tables.table('admin_users'),
      options: {
        navigation: access,
        listProperties: ['id', 'email', 'created_at'],
        properties: {
          password_hash: { isVisible: false },
          password: {
            type: 'password',
            isVisible: { list: false, show: false, edit: true, filter: false },
            description: `Поне ${MIN_ADMIN_PASSWORD_LENGTH} знака. Оставете празно, за да не я сменяте.`,
          },
          created_at: { isVisible: { list: true, show: true, edit: false, filter: false } },
        },
        actions: {
          new: { before: hashAdminPassword },
          edit: { before: hashAdminPassword },
          delete: { before: refuseDeletingYourself() },
          bulkDelete: { isAccessible: false },
        },
      },
    },
    ...historyResources(tables),
  ];
}
