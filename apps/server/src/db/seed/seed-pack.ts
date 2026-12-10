import { eq } from 'drizzle-orm';
import type { Database } from '../client';
import { cards, packs } from '../schema';

export type SeedCard =
  | { type: 'prompt'; text: string; pick: number; draw: number; nsfw: boolean }
  | { type: 'response'; text: string; nsfw: boolean };

export interface SeedPack {
  slug: string;
  name: string;
  description: string | null;
  nsfw: boolean;
  sortOrder: number;
  cards: SeedCard[];
}

export type SeedResult = { status: 'created'; cardCount: number } | { status: 'exists' };

/**
 * Inserts a pack and its cards in one transaction, unless a pack with that slug already exists.
 * Existing packs are never touched: after the first import, cards are edited in the admin.
 */
export async function seedPack(db: Database, pack: SeedPack): Promise<SeedResult> {
  return db.transaction(async (tx) => {
    const [existing] = await tx
      .select({ id: packs.id })
      .from(packs)
      .where(eq(packs.slug, pack.slug));
    if (existing) return { status: 'exists' };

    const [created] = await tx
      .insert(packs)
      .values({
        slug: pack.slug,
        name: pack.name,
        description: pack.description,
        nsfw: pack.nsfw,
        sortOrder: pack.sortOrder,
      })
      .returning({ id: packs.id });
    if (!created) throw new Error(`Inserting pack ${pack.slug} returned no row`);

    if (pack.cards.length > 0) {
      await tx.insert(cards).values(
        pack.cards.map((card) => ({
          packId: created.id,
          type: card.type,
          text: card.text,
          nsfw: card.nsfw,
          pick: card.type === 'prompt' ? card.pick : null,
          draw: card.type === 'prompt' ? card.draw : 0,
        })),
      );
    }
    return { status: 'created', cardCount: pack.cards.length };
  });
}
