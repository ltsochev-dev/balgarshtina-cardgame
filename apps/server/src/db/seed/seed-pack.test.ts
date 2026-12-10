import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createDatabase } from '../client';
import { runMigrations } from '../migrate';
import { cards, packs } from '../schema';
import { type SeedPack, seedPack } from './seed-pack';

const databaseUrl =
  process.env.DATABASE_URL ?? 'postgres://balgarshtina:balgarshtina@localhost:5432/balgarshtina';

const database = createDatabase(databaseUrl, () => {});
const slug = `test-seed-${randomUUID()}`;

beforeAll(() => runMigrations(database.db));
afterAll(async () => {
  const [pack] = await database.db.select().from(packs).where(eq(packs.slug, slug));
  if (pack) {
    await database.db.delete(cards).where(eq(cards.packId, pack.id));
    await database.db.delete(packs).where(eq(packs.id, pack.id));
  }
  await database.close();
});

const pack: SeedPack = {
  slug,
  name: 'Тестово тесте',
  description: null,
  nsfw: false,
  sortOrder: 0,
  cards: [
    { type: 'prompt', text: 'Какво ме поддържа във форма? ___', pick: 1, draw: 0, nsfw: false },
    { type: 'response', text: 'Секси пилот в Кокпит.', nsfw: true },
  ],
};

describe('seedPack', () => {
  it('creates the pack with its cards, then leaves an existing pack alone', async () => {
    expect(await seedPack(database.db, pack)).toEqual({ status: 'created', cardCount: 2 });
    expect(await seedPack(database.db, pack)).toEqual({ status: 'exists' });

    const [stored] = await database.db.select().from(packs).where(eq(packs.slug, slug));
    if (!stored) throw new Error('The pack was not saved');
    const rows = await database.db
      .select({ type: cards.type, text: cards.text, pick: cards.pick, nsfw: cards.nsfw })
      .from(cards)
      .where(eq(cards.packId, stored.id))
      .orderBy(cards.id);
    expect(rows).toEqual([
      { type: 'prompt', text: 'Какво ме поддържа във форма? ___', pick: 1, nsfw: false },
      { type: 'response', text: 'Секси пилот в Кокпит.', pick: null, nsfw: true },
    ]);
  });
});
