import { localeSchema } from '@balgarshtina/protocol';
import { z } from 'zod';
import type { PageRequest } from './live-rooms';

type CardStatsBase = {
  cardId: number;
  packId: number;
  packName: string;
  text: string;
  active: boolean;
};

/** Counts per response card; only plays in rounds that had a winner count (a play with `won`), since a skipped round could not be won. */
export type ResponseCardCounts = CardStatsBase & {
  plays: number;
  wins: number;
};

/** Counts per prompt card: rounds it was dealt in, how many ended without a winner, plays in rounds with a winner. */
export type PromptCardCounts = CardStatsBase & {
  pick: number;
  rounds: number;
  skipped: number;
  submissions: number;
};

export type ResponseCardStats = ResponseCardCounts & {
  winRate: number | null;
};

export type PromptCardStats = PromptCardCounts & {
  skipRate: number | null;
  averageSubmissions: number | null;
};

const responseSortKeys = ['plays', 'wins', 'winRate', 'cardId'] as const;
const promptSortKeys = ['rounds', 'skipped', 'skipRate', 'averageSubmissions', 'cardId'] as const;

export type ResponseSortKey = (typeof responseSortKeys)[number];
export type PromptSortKey = (typeof promptSortKeys)[number];

const common = {
  packId: z.coerce.number().int().positive().nullable().catch(null),
  locale: localeSchema.nullable().catch(null),
  minPlays: z.coerce.number().int().min(0).max(1_000_000).catch(0),
  direction: z.enum(['asc', 'desc']).catch('desc'),
};

export const cardStatsQuerySchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('response'),
    ...common,
    sortBy: z.enum(responseSortKeys).catch('winRate'),
  }),
  z.object({
    type: z.literal('prompt'),
    ...common,
    sortBy: z.enum(promptSortKeys).catch('rounds'),
  }),
]);

export type CardStatsQuery = z.infer<typeof cardStatsQuerySchema>;
export type CardStatsFilter = Pick<CardStatsQuery, 'packId' | 'locale'>;

export const DEFAULT_CARD_STATS_QUERY: CardStatsQuery = {
  type: 'response',
  packId: null,
  locale: null,
  minPlays: 0,
  sortBy: 'winRate',
  direction: 'desc',
};

export function parseCardStatsQuery(payload: unknown): CardStatsQuery {
  const parsed = cardStatsQuerySchema.safeParse(payload);
  return parsed.success ? parsed.data : DEFAULT_CARD_STATS_QUERY;
}

function ratio(part: number, whole: number): number | null {
  return whole === 0 ? null : part / whole;
}

export function responseCardStats(counts: ResponseCardCounts): ResponseCardStats {
  return { ...counts, winRate: ratio(counts.wins, counts.plays) };
}

export function promptCardStats(counts: PromptCardCounts): PromptCardStats {
  return {
    ...counts,
    skipRate: ratio(counts.skipped, counts.rounds),
    averageSubmissions: ratio(counts.submissions, counts.rounds - counts.skipped),
  };
}

/** Sorts by `key`; cards without a value (never played) go last either way, ties by card id. */
export function rankBy<T extends { cardId: number }>(
  rows: readonly T[],
  key: keyof T & string,
  direction: 'asc' | 'desc',
): T[] {
  const sign = direction === 'asc' ? 1 : -1;
  return [...rows].sort((a, b) => {
    const left = a[key] as number | null;
    const right = b[key] as number | null;
    if (left === right) return a.cardId - b.cardId;
    if (left === null) return 1;
    if (right === null) return -1;
    return (left - right) * sign || a.cardId - b.cardId;
  });
}

export interface PackOption {
  value: number;
  label: string;
}

export interface CardStatsSource {
  packs(): Promise<PackOption[]>;
  responseCounts(filter: CardStatsFilter): Promise<ResponseCardCounts[]>;
  promptCounts(filter: CardStatsFilter): Promise<PromptCardCounts[]>;
}

export type CardStatsResponse = {
  query: CardStatsQuery;
  packs: PackOption[];
} & ({ type: 'response'; rows: ResponseCardStats[] } | { type: 'prompt'; rows: PromptCardStats[] });

export async function cardStatsReport(
  source: CardStatsSource,
  query: CardStatsQuery,
): Promise<CardStatsResponse> {
  const packs = await source.packs();
  if (query.type === 'response') {
    const rows = (await source.responseCounts(query))
      .filter((row) => row.plays >= query.minPlays)
      .map(responseCardStats);
    return { query, packs, type: 'response', rows: rankBy(rows, query.sortBy, query.direction) };
  }
  const rows = (await source.promptCounts(query))
    .filter((row) => row.rounds >= query.minPlays)
    .map(promptCardStats);
  return { query, packs, type: 'prompt', rows: rankBy(rows, query.sortBy, query.direction) };
}

/** The handler of the "Статистика на картите" page: POST with filters, GET with the defaults. */
export function cardStatsHandler(source: CardStatsSource) {
  return (request: PageRequest): Promise<CardStatsResponse> =>
    cardStatsReport(
      source,
      request.method === 'post' ? parseCardStatsQuery(request.payload) : DEFAULT_CARD_STATS_QUERY,
    );
}
