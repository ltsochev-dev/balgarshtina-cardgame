import {
  type CardPool,
  type Locale,
  localeSchema,
  type PromptCard,
  promptCardSchema,
  type ResponseCard,
  responseCardSchema,
} from '@balgarshtina/protocol';
import { asc, eq } from 'drizzle-orm';
import type { z } from 'zod';
import type { Database } from '../db/client';
import { cards } from '../db/schema';
import type { CardSource, PoolFilter } from '../rooms';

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
}

type CardRow = Awaited<ReturnType<typeof loadActiveCards>>[number];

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

function textIn(row: CardRow, locale: Locale): string | undefined {
  if (locale === CARD_TEXT_LOCALE) return row.text;
  return row.locales.find((translation) => translation.locale === locale)?.text;
}

function indexLocale(rows: CardRow[], locale: Locale, log: CatalogLogger): LocaleCards {
  const result: LocaleCards = { prompts: [], responses: [] };
  for (const row of rows) {
    const text = textIn(row, locale);
    if (text === undefined) continue;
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
    const rows = await loadActiveCards(this.db);
    const byLocale = new Map<Locale, LocaleCards>();
    for (const locale of localeSchema.options) {
      const localeCards = indexLocale(rows, locale, this.log);
      byLocale.set(locale, localeCards);
      this.log.info(
        { locale, prompts: localeCards.prompts.length, responses: localeCards.responses.length },
        'card catalog loaded',
      );
    }
    this.byLocale = byLocale;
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
