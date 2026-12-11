import { type Locale, localeSchema, PACK_TEXT_LOCALE, type PackFile } from '@balgarshtina/protocol';
import { and, asc, eq, inArray, notInArray } from 'drizzle-orm';
import type { Database } from '../db/client';
import { cardLocales, cards, packLocales, packs } from '../db/schema';
import {
  type ActiveCardText,
  type PackPlan,
  type PackTranslation,
  type PlannedCard,
  planPackImport,
  type StoredPack,
  type Translations,
} from './pack-plan';

export type Transaction = Parameters<Parameters<Database['transaction']>[0]>[0];

export interface PackImportOptions {
  /** Update the pack when its slug exists; otherwise such a file is refused. */
  update: boolean;
  /** Plan and report, but write nothing. */
  dryRun: boolean;
}

export type PackImportResult =
  | { status: 'exists'; slug: string }
  | { status: 'refused'; plan: PackPlan }
  | { status: 'planned'; plan: PackPlan }
  | { status: 'imported'; plan: PackPlan };

const INSERT_CHUNK = 500;

function chunks<T>(items: readonly T[], size = INSERT_CHUNK): T[][] {
  const result: T[][] = [];
  for (let start = 0; start < items.length; start += size) {
    result.push(items.slice(start, start + size));
  }
  return result;
}

function translationsFrom(rows: { locale: string; text: string }[]): Translations {
  const translations: Translations = {};
  for (const row of rows) {
    if (row.locale !== PACK_TEXT_LOCALE && localeSchema.safeParse(row.locale).success) {
      translations[row.locale as Locale] = row.text;
    }
  }
  return translations;
}

export async function loadStoredPack(tx: Transaction, slug: string): Promise<StoredPack | null> {
  const pack = await tx.query.packs.findFirst({
    where: eq(packs.slug, slug),
    with: {
      locales: true,
      cards: { orderBy: asc(cards.id), with: { locales: true } },
    },
  });
  if (!pack) return null;
  const translations: Partial<Record<Locale, PackTranslation>> = {};
  for (const row of pack.locales) {
    if (row.locale === PACK_TEXT_LOCALE || !localeSchema.safeParse(row.locale).success) continue;
    translations[row.locale as Locale] = { name: row.name, description: row.description };
  }
  return {
    id: pack.id,
    slug: pack.slug,
    name: pack.name,
    description: pack.description,
    nsfw: pack.nsfw,
    sortOrder: pack.sortOrder,
    translations,
    cards: pack.cards.map((card) => ({
      id: card.id,
      importId: card.importId,
      type: card.type,
      text: card.text,
      translations: translationsFrom(card.locales),
      draw: card.draw,
      nsfw: card.nsfw,
      active: card.active,
    })),
  };
}

async function loadActiveTexts(tx: Transaction): Promise<ActiveCardText[]> {
  const rows = await tx.query.cards.findMany({
    where: eq(cards.active, true),
    columns: { id: true, text: true },
    with: {
      pack: { columns: { slug: true } },
      locales: { columns: { locale: true, text: true } },
    },
  });
  return rows.flatMap((row) => [
    { cardId: row.id, packSlug: row.pack.slug, locale: PACK_TEXT_LOCALE, text: row.text },
    ...Object.entries(translationsFrom(row.locales)).map(([locale, text]) => ({
      cardId: row.id,
      packSlug: row.pack.slug,
      locale: locale as Locale,
      text: text ?? '',
    })),
  ]);
}

function cardColumns(card: PlannedCard) {
  return {
    type: card.type,
    text: card.text,
    pick: card.pick,
    draw: card.draw,
    nsfw: card.nsfw,
    active: true,
    importId: card.importId,
  };
}

async function insertCards(tx: Transaction, packId: number, planned: PlannedCard[]) {
  for (const batch of chunks(planned)) {
    const inserted = await tx
      .insert(cards)
      .values(batch.map((card) => ({ ...cardColumns(card), packId })))
      .returning({ id: cards.id });
    const translations = batch.flatMap((card, index) => {
      const cardId = inserted[index]?.id;
      if (cardId === undefined) throw new Error(`Inserting ${card.source} returned no id`);
      return Object.entries(card.translations).map(([locale, text]) => ({
        cardId,
        locale,
        text: text ?? '',
      }));
    });
    for (const rows of chunks(translations)) await tx.insert(cardLocales).values(rows);
  }
}

async function replaceCardTranslations(tx: Transaction, cardId: number, wanted: Translations) {
  const locales = Object.keys(wanted);
  await tx
    .delete(cardLocales)
    .where(
      locales.length === 0
        ? eq(cardLocales.cardId, cardId)
        : and(eq(cardLocales.cardId, cardId), notInArray(cardLocales.locale, locales)),
    );
  for (const [locale, text] of Object.entries(wanted)) {
    await tx
      .insert(cardLocales)
      .values({ cardId, locale, text: text ?? '' })
      .onConflictDoUpdate({
        target: [cardLocales.cardId, cardLocales.locale],
        set: { text: text ?? '' },
      });
  }
}

async function replacePackTranslations(
  tx: Transaction,
  packId: number,
  wanted: PackPlan['pack']['translations'],
) {
  const locales = Object.keys(wanted);
  await tx
    .delete(packLocales)
    .where(
      locales.length === 0
        ? eq(packLocales.packId, packId)
        : and(eq(packLocales.packId, packId), notInArray(packLocales.locale, locales)),
    );
  for (const [locale, translation] of Object.entries(wanted)) {
    if (!translation) continue;
    await tx
      .insert(packLocales)
      .values({ packId, locale, ...translation })
      .onConflictDoUpdate({ target: [packLocales.packId, packLocales.locale], set: translation });
  }
}

/** Writes a plan that has no errors. The caller runs it inside the transaction it planned in. */
export async function applyPackPlan(tx: Transaction, plan: PackPlan): Promise<number> {
  const { translations, ...packColumns } = plan.pack;
  let packId = plan.packId;
  if (packId === null) {
    const [created] = await tx.insert(packs).values(packColumns).returning({ id: packs.id });
    if (!created) throw new Error(`Inserting pack ${plan.pack.slug} returned no row`);
    packId = created.id;
  } else if (plan.packChanges.length > 0) {
    await tx.update(packs).set(packColumns).where(eq(packs.id, packId));
  }
  if (plan.mode === 'create' || plan.packChanges.includes('translations')) {
    await replacePackTranslations(tx, packId, translations);
  }

  await insertCards(tx, packId, plan.added);
  for (const change of plan.changed) {
    const { type: _type, ...columns } = cardColumns(change.card);
    await tx.update(cards).set(columns).where(eq(cards.id, change.cardId));
    if (change.fields.includes('translations')) {
      await replaceCardTranslations(tx, change.cardId, change.card.translations);
    }
  }
  const retiredIds = plan.retired.map((card) => card.cardId);
  for (const ids of chunks(retiredIds)) {
    await tx.update(cards).set({ active: false }).where(inArray(cards.id, ids));
  }
  return packId;
}

/**
 * Validates and diffs `file` against the database, then writes it in the same transaction unless
 * it is a dry run or the plan has errors. The pack row is locked first, so two imports of the same
 * pack run one after the other. The caller reloads the catalog after an import.
 */
export async function importPack(
  db: Database,
  file: PackFile,
  options: PackImportOptions,
): Promise<PackImportResult> {
  return db.transaction(async (tx) => {
    const slug = file.pack.slug;
    const [locked] = await tx
      .select({ id: packs.id })
      .from(packs)
      .where(eq(packs.slug, slug))
      .for('update');
    if (locked && !options.update) return { status: 'exists', slug };

    const stored = locked ? await loadStoredPack(tx, slug) : null;
    const plan = planPackImport(file, stored, await loadActiveTexts(tx));
    if (plan.errors.length > 0) return { status: 'refused', plan };
    if (options.dryRun) return { status: 'planned', plan };
    await applyPackPlan(tx, plan);
    return { status: 'imported', plan };
  });
}
