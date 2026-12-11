import {
  normalizeCardText,
  normalizePackText,
  PACK_FORMAT,
  PACK_FORMAT_VERSION,
  type PackCardTexts,
  type PackFileInput,
} from '@balgarshtina/protocol';
import { eq } from 'drizzle-orm';
import type { Database } from '../db/client';
import { cards, packs } from '../db/schema';
import { loadStoredPack, type Transaction } from './pack-import';
import type { StoredCard, Translations } from './pack-plan';

export interface PackExportOptions {
  /** Written as `$schema`, so an editor checks the file; left out when unknown. */
  schemaUrl?: string | undefined;
}

/** `c<dbId>`, or `c<dbId>-2`, `-3`… when another card of the pack already has that id. */
export function exportIdFor(cardId: number, used: ReadonlySet<string>): string {
  const base = `c${cardId}`;
  if (!used.has(base)) return base;
  for (let n = 2; ; n++) {
    const candidate = `${base}-${n}`;
    if (!used.has(candidate)) return candidate;
  }
}

function cardTexts(card: StoredCard): PackCardTexts {
  const translations: Translations = Object.fromEntries(
    Object.entries(card.translations).map(([locale, text]) => [
      locale,
      normalizeCardText(text ?? ''),
    ]),
  );
  return { ...translations, bg: normalizeCardText(card.text) };
}

function localizedPackText(
  bg: string | null,
  translations: Partial<Record<string, string | null>>,
): Record<string, string> {
  const result: Record<string, string> = {};
  if (bg !== null) result.bg = normalizePackText(bg);
  for (const [locale, text] of Object.entries(translations)) {
    if (text !== null && text !== undefined) result[locale] = normalizePackText(text);
  }
  return result;
}

async function saveMissingImportIds(tx: Transaction, active: StoredCard[], all: StoredCard[]) {
  const used = new Set(all.flatMap((card) => (card.importId === null ? [] : [card.importId])));
  const ids = new Map<number, string>();
  for (const card of active) {
    if (card.importId !== null) continue;
    const importId = exportIdFor(card.id, used);
    used.add(importId);
    ids.set(card.id, importId);
    await tx.update(cards).set({ importId }).where(eq(cards.id, card.id));
  }
  return ids;
}

/**
 * Writes a pack's active cards in the latest file format. Retired cards are left out: listing them
 * would bring them back on the next import. A card without an import id (made in the admin, or seeded
 * before ids existed) gets one, saved to `cards.import_id`, so importing the export with update
 * matches the same cards instead of adding copies.
 */
export async function exportPack(
  db: Database,
  slug: string,
  options: PackExportOptions = {},
): Promise<PackFileInput | null> {
  return db.transaction(async (tx) => {
    const [locked] = await tx
      .select({ id: packs.id })
      .from(packs)
      .where(eq(packs.slug, slug))
      .for('update');
    if (!locked) return null;
    const pack = await loadStoredPack(tx, slug);
    if (!pack) return null;

    const active = pack.cards.filter((card) => card.active);
    const assigned = await saveMissingImportIds(tx, active, pack.cards);
    const idOf = (card: StoredCard): string => {
      const id = card.importId ?? assigned.get(card.id);
      if (id === undefined) throw new Error(`Card #${card.id} has no import id`);
      return id;
    };
    const nsfwOf = (card: StoredCard) => (card.nsfw === pack.nsfw ? {} : { nsfw: card.nsfw });

    const names = Object.fromEntries(
      Object.entries(pack.translations).map(([locale, t]) => [locale, t?.name ?? null]),
    );
    const descriptions = Object.fromEntries(
      Object.entries(pack.translations).map(([locale, t]) => [locale, t?.description ?? null]),
    );
    const description = localizedPackText(pack.description, descriptions);

    return {
      ...(options.schemaUrl ? { $schema: options.schemaUrl } : {}),
      format: PACK_FORMAT,
      version: PACK_FORMAT_VERSION,
      pack: {
        slug: pack.slug,
        name: { ...localizedPackText(null, names), bg: normalizePackText(pack.name) },
        ...(Object.keys(description).length > 0 ? { description } : {}),
        nsfw: pack.nsfw,
        sortOrder: pack.sortOrder,
      },
      prompts: active
        .filter((card) => card.type === 'prompt')
        .map((card) => ({
          id: idOf(card),
          text: cardTexts(card),
          ...(card.draw === 0 ? {} : { draw: card.draw }),
          ...nsfwOf(card),
        })),
      responses: active
        .filter((card) => card.type === 'response')
        .map((card) => ({ id: idOf(card), text: cardTexts(card), ...nsfwOf(card) })),
    };
  });
}
