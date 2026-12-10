import {
  type CardPool,
  type Locale,
  localeSchema,
  type PackSummary,
  type PromptCard,
  promptCardSchema,
  type ResponseCard,
  responseCardSchema,
} from '@balgarshtina/protocol';
import { asc, eq } from 'drizzle-orm';
import type { z } from 'zod';
import type { Database } from '../db/client';
import { cards, packs } from '../db/schema';
import type { CardSource, PoolFilter } from '../rooms';
import { cardMatchKey } from './match-key';

/** `cards.text` is Bulgarian; every other locale comes from `card_locales`. */
const CARD_TEXT_LOCALE: Locale = 'bg';

export interface CatalogLogger {
  info(details: object, message: string): void;
  warn(details: object, message: string): void;
}

interface CatalogEntry<T> {
  packId: string;
  nsfw: boolean;
  card: T;
}

interface LocaleCards {
  prompts: CatalogEntry<PromptCard>[];
  responses: CatalogEntry<ResponseCard>[];
  matchKeys: Set<string>;
}

type CardRow = Awaited<ReturnType<typeof loadActiveCards>>[number];
type PackRow = Awaited<ReturnType<typeof loadPacks>>[number];

function loadActiveCards(db: Database) {
  return db.query.cards.findMany({
    where: eq(cards.active, true),
    orderBy: asc(cards.id),
    with: {
      pack: { columns: { nsfw: true } },
      locales: { columns: { locale: true, text: true } },
    },
  });
}

function loadPacks(db: Database) {
  return db.query.packs.findMany({
    orderBy: [asc(packs.sortOrder), asc(packs.id)],
    with: { locales: { columns: { locale: true, name: true, description: true } } },
  });
}

/**
 * A pack's name and description fall back to Bulgarian, unlike card text: the pack is only listed
 * when it has cards in the locale, and a missing translated name should not hide those cards.
 */
function summarizePacks(
  packRows: PackRow[],
  locale: Locale,
  localeCards: LocaleCards,
): PackSummary[] {
  const counts = new Map<string, { promptCount: number; responseCount: number }>();
  const countFor = (packId: string) => {
    let count = counts.get(packId);
    if (!count) {
      count = { promptCount: 0, responseCount: 0 };
      counts.set(packId, count);
    }
    return count;
  };
  for (const entry of localeCards.prompts) countFor(entry.packId).promptCount++;
  for (const entry of localeCards.responses) countFor(entry.packId).responseCount++;

  return packRows.flatMap((pack) => {
    const id = String(pack.id);
    const count = counts.get(id);
    if (!count) return [];
    const translation =
      locale === CARD_TEXT_LOCALE
        ? undefined
        : pack.locales.find((candidate) => candidate.locale === locale);
    return [
      {
        id,
        slug: pack.slug,
        name: translation?.name ?? pack.name,
        description: translation?.description ?? pack.description,
        nsfw: pack.nsfw,
        ...count,
      },
    ];
  });
}

function textIn(row: CardRow, locale: Locale): string | undefined {
  if (locale === CARD_TEXT_LOCALE) return row.text;
  return row.locales.find((translation) => translation.locale === locale)?.text;
}

function indexLocale(rows: CardRow[], locale: Locale, log: CatalogLogger): LocaleCards {
  const result: LocaleCards = { prompts: [], responses: [], matchKeys: new Set() };
  for (const row of rows) {
    const text = textIn(row, locale);
    if (text === undefined) continue;
    result.matchKeys.add(cardMatchKey(text));
    const id = String(row.id);
    const entry = { packId: String(row.packId), nsfw: row.nsfw || row.pack.nsfw };
    const rejected = (error: z.ZodError) =>
      log.warn(
        { cardId: row.id, locale, issues: error.issues.map((issue) => issue.message) },
        'skipping an invalid card',
      );
    if (row.type === 'prompt') {
      const parsed = promptCardSchema.safeParse({ id, text, pick: row.pick, draw: row.draw });
      if (parsed.success) result.prompts.push({ ...entry, card: parsed.data });
      else rejected(parsed.error);
    } else {
      const parsed = responseCardSchema.safeParse({ id, text });
      if (parsed.success) result.responses.push({ ...entry, card: parsed.data });
      else rejected(parsed.error);
    }
  }
  return result;
}

/**
 * Every active card, by locale, held in memory: dealing never touches the database.
 * A card with no text in a locale is left out of that locale; it never falls back to Bulgarian.
 */
export class CardCatalog implements CardSource {
  private byLocale = new Map<Locale, LocaleCards>();
  private packsByLocale = new Map<Locale, PackSummary[]>();

  constructor(
    private readonly db: Database,
    private readonly log: CatalogLogger,
  ) {}

  static async load(db: Database, log: CatalogLogger): Promise<CardCatalog> {
    const catalog = new CardCatalog(db, log);
    await catalog.reload();
    return catalog;
  }

  async reload(): Promise<void> {
    const [rows, packRows] = await Promise.all([loadActiveCards(this.db), loadPacks(this.db)]);
    const byLocale = new Map<Locale, LocaleCards>();
    const packsByLocale = new Map<Locale, PackSummary[]>();
    for (const locale of localeSchema.options) {
      const localeCards = indexLocale(rows, locale, this.log);
      byLocale.set(locale, localeCards);
      packsByLocale.set(locale, summarizePacks(packRows, locale, localeCards));
      this.log.info(
        { locale, prompts: localeCards.prompts.length, responses: localeCards.responses.length },
        'card catalog loaded',
      );
    }
    this.byLocale = byLocale;
    this.packsByLocale = packsByLocale;
  }

  /** Packs with at least one dealable card in the locale; the counts include NSFW cards. */
  packsFor(locale: Locale): PackSummary[] {
    return this.packsByLocale.get(locale) ?? [];
  }

  /** Whether an active card in the locale has the same text, as `cardMatchKey` compares it. */
  hasCard(locale: Locale, text: string): boolean {
    return this.byLocale.get(locale)?.matchKeys.has(cardMatchKey(text)) ?? false;
  }

  /** An empty `packIds` means every pack. NSFW cards, and every card of an NSFW pack, need `nsfw`. */
  poolFor({ locale, packIds, nsfw }: PoolFilter): CardPool {
    const localeCards = this.byLocale.get(locale);
    if (!localeCards) return { prompts: [], responses: [] };
    const chosenPacks = new Set(packIds);
    const included = (entry: CatalogEntry<unknown>) =>
      (chosenPacks.size === 0 || chosenPacks.has(entry.packId)) && (nsfw || !entry.nsfw);
    return {
      prompts: localeCards.prompts.filter(included).map((entry) => entry.card),
      responses: localeCards.responses.filter(included).map((entry) => entry.card),
    };
  }
}
