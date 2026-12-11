import type { GameState } from '@balgarshtina/game-core';
import type { GameMode, GameOverReason, PlayerId, Settings } from '@balgarshtina/protocol';
import { relations, sql } from 'drizzle-orm';
import {
  boolean,
  check,
  index,
  integer,
  jsonb,
  pgTable,
  serial,
  smallint,
  text,
  timestamp,
  uniqueIndex,
  varchar,
} from 'drizzle-orm/pg-core';

export const packs = pgTable('packs', {
  id: serial('id').primaryKey(),
  slug: text('slug').notNull().unique(),
  name: text('name').notNull(),
  description: text('description'),
  isOfficial: boolean('is_official').notNull().default(true),
  ownerId: integer('owner_id'),
  nsfw: boolean('nsfw').notNull().default(false),
  sortOrder: integer('sort_order').notNull().default(0),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const packLocales = pgTable(
  'pack_locales',
  {
    id: serial('id').primaryKey(),
    packId: integer('pack_id')
      .notNull()
      .references(() => packs.id, { onDelete: 'cascade' }),
    locale: varchar('locale', { length: 10 }).notNull(),
    name: text('name'),
    description: text('description'),
  },
  (table) => [uniqueIndex('pack_locales_pack_id_locale_idx').on(table.packId, table.locale)],
);

export const cardTypes = ['prompt', 'response'] as const;
export type CardType = (typeof cardTypes)[number];

export const cards = pgTable(
  'cards',
  {
    id: serial('id').primaryKey(),
    packId: integer('pack_id')
      .notNull()
      .references(() => packs.id, { onDelete: 'restrict' }),
    type: text('type', { enum: cardTypes }).notNull(),
    pick: smallint('pick'),
    draw: smallint('draw').notNull().default(0),
    text: text('text').notNull(),
    nsfw: boolean('nsfw').notNull().default(false),
    active: boolean('active').notNull().default(true),
    importId: text('import_id'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('cards_pack_id_idx').on(table.packId),
    uniqueIndex('cards_pack_id_import_id_idx').on(table.packId, table.importId),
    check(
      'cards_type_pick_draw',
      sql`(${table.type} = 'prompt' AND ${table.pick} BETWEEN 1 AND 3 AND ${table.draw} >= 0)
        OR (${table.type} = 'response' AND ${table.pick} IS NULL AND ${table.draw} = 0)`,
    ),
  ],
);

export const cardLocales = pgTable(
  'card_locales',
  {
    id: serial('id').primaryKey(),
    cardId: integer('card_id')
      .notNull()
      .references(() => cards.id, { onDelete: 'cascade' }),
    locale: varchar('locale', { length: 10 }).notNull(),
    text: text('text').notNull(),
  },
  (table) => [uniqueIndex('card_locales_card_id_locale_idx').on(table.cardId, table.locale)],
);

export const adminUsers = pgTable('admin_users', {
  id: serial('id').primaryKey(),
  email: text('email').notNull().unique(),
  passwordHash: text('password_hash').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const cardRequestStatuses = ['pending', 'approved', 'rejected'] as const;
export type CardRequestStatus = (typeof cardRequestStatuses)[number];

export const cardRequests = pgTable(
  'card_requests',
  {
    id: serial('id').primaryKey(),
    type: text('type', { enum: cardTypes }).notNull(),
    pick: smallint('pick'),
    text: text('text').notNull(),
    locale: varchar('locale', { length: 10 }).notNull().default('bg'),
    matchKey: text('match_key').notNull(),
    nsfw: boolean('nsfw').notNull().default(false),
    authorName: text('author_name'),
    status: text('status', { enum: cardRequestStatuses }).notNull().default('pending'),
    reviewNote: text('review_note'),
    cardId: integer('card_id').references(() => cards.id, { onDelete: 'set null' }),
    reviewedBy: integer('reviewed_by').references(() => adminUsers.id, { onDelete: 'set null' }),
    reviewedAt: timestamp('reviewed_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('card_requests_locale_match_key_idx').on(table.locale, table.matchKey),
    index('card_requests_status_created_at_idx').on(table.status, table.createdAt),
    check(
      'card_requests_type_pick',
      sql`(${table.type} = 'prompt' AND ${table.pick} BETWEEN 1 AND 3)
        OR (${table.type} = 'response' AND ${table.pick} IS NULL)`,
    ),
  ],
);

export interface StoredRoomState {
  game: GameState;
  tokenHashes: Record<string, PlayerId>;
}

export const roomSnapshots = pgTable('room_snapshots', {
  code: text('code').primaryKey(),
  state: jsonb('state').$type<StoredRoomState>().notNull(),
  version: integer('version').notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const gameEndReasons = [
  'scoreLimit',
  'promptsExhausted',
  'notEnoughPlayers',
] as const satisfies readonly GameOverReason[];

export const gameModes = ['judge', 'vote'] as const satisfies readonly GameMode[];

export const games = pgTable(
  'games',
  {
    id: serial('id').primaryKey(),
    roomCode: text('room_code').notNull(),
    locale: varchar('locale', { length: 10 }).notNull(),
    settings: jsonb('settings').$type<Settings>().notNull(),
    endReason: text('end_reason', { enum: gameEndReasons }).notNull(),
    startedAt: timestamp('started_at', { withTimezone: true }).notNull(),
    endedAt: timestamp('ended_at', { withTimezone: true }).notNull(),
  },
  (table) => [index('games_ended_at_idx').on(table.endedAt)],
);

export const gamePlayers = pgTable(
  'game_players',
  {
    id: serial('id').primaryKey(),
    gameId: integer('game_id')
      .notNull()
      .references(() => games.id, { onDelete: 'cascade' }),
    playerId: text('player_id').notNull(),
    nickname: text('nickname').notNull(),
    score: integer('score').notNull(),
    isWinner: boolean('is_winner').notNull().default(false),
    leftEarly: boolean('left_early').notNull().default(false),
  },
  (table) => [uniqueIndex('game_players_game_id_player_id_idx').on(table.gameId, table.playerId)],
);

export const rounds = pgTable(
  'rounds',
  {
    id: serial('id').primaryKey(),
    gameId: integer('game_id')
      .notNull()
      .references(() => games.id, { onDelete: 'cascade' }),
    number: integer('number').notNull(),
    mode: text('mode', { enum: gameModes }).notNull().default('judge'),
    judgeId: integer('judge_id').references(() => gamePlayers.id, { onDelete: 'cascade' }),
    promptCardId: integer('prompt_card_id').notNull(),
    winnerId: integer('winner_id').references(() => gamePlayers.id, { onDelete: 'cascade' }),
  },
  (table) => [
    uniqueIndex('rounds_game_id_number_idx').on(table.gameId, table.number),
    index('rounds_prompt_card_id_idx').on(table.promptCardId),
  ],
);

export const plays = pgTable(
  'plays',
  {
    id: serial('id').primaryKey(),
    roundId: integer('round_id')
      .notNull()
      .references(() => rounds.id, { onDelete: 'cascade' }),
    gamePlayerId: integer('game_player_id')
      .notNull()
      .references(() => gamePlayers.id, { onDelete: 'cascade' }),
    cardIds: integer('card_ids').array().notNull(),
    won: boolean('won').notNull().default(false),
    votes: integer('votes'),
  },
  (table) => [
    index('plays_round_id_idx').on(table.roundId),
    index('plays_game_player_id_idx').on(table.gamePlayerId),
  ],
);

export const packsRelations = relations(packs, ({ many }) => ({
  locales: many(packLocales),
  cards: many(cards),
}));

export const packLocalesRelations = relations(packLocales, ({ one }) => ({
  pack: one(packs, { fields: [packLocales.packId], references: [packs.id] }),
}));

export const cardsRelations = relations(cards, ({ one, many }) => ({
  pack: one(packs, { fields: [cards.packId], references: [packs.id] }),
  locales: many(cardLocales),
}));

export const cardLocalesRelations = relations(cardLocales, ({ one }) => ({
  card: one(cards, { fields: [cardLocales.cardId], references: [cards.id] }),
}));

export const cardRequestsRelations = relations(cardRequests, ({ one }) => ({
  card: one(cards, { fields: [cardRequests.cardId], references: [cards.id] }),
  reviewer: one(adminUsers, { fields: [cardRequests.reviewedBy], references: [adminUsers.id] }),
}));
