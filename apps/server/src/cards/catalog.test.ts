import { randomUUID } from 'node:crypto';
import { inArray } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createDatabase } from '../db/client';
import { runMigrations } from '../db/migrate';
import { cardLocales, cards, packLocales, packs } from '../db/schema';
import { CardCatalog, type CatalogLogger } from './catalog';

const databaseUrl =
  process.env.DATABASE_URL ?? 'postgres://balgarshtina:balgarshtina@localhost:5432/balgarshtina';

const database = createDatabase(databaseUrl, () => {});
const db = database.db;

class RecordingLogger implements CatalogLogger {
  readonly warnings: object[] = [];
  info(): void {}
  warn(details: object): void {
    this.warnings.push(details);
  }
}

const packIds: number[] = [];
let safePack = '';
let nsfwPack = '';
let emptyPack = '';
const cardIds: Record<string, number> = {};

async function insertPack(
  nsfw: boolean,
  values: Partial<typeof packs.$inferInsert> = {},
): Promise<string> {
  const [pack] = await db
    .insert(packs)
    .values({ slug: `test-catalog-${randomUUID()}`, name: 'Тестово тесте', nsfw, ...values })
    .returning({ id: packs.id });
  if (!pack) throw new Error('No pack inserted');
  packIds.push(pack.id);
  return String(pack.id);
}

async function insertCard(
  name: string,
  values: Omit<typeof cards.$inferInsert, 'packId'> & { packId: string },
  english?: string,
) {
  const [card] = await db
    .insert(cards)
    .values({ ...values, packId: Number(values.packId) })
    .returning({ id: cards.id });
  if (!card) throw new Error('No card inserted');
  cardIds[name] = card.id;
  if (english !== undefined) {
    await db.insert(cardLocales).values({ cardId: card.id, locale: 'en', text: english });
  }
}

const id = (name: string) => String(cardIds[name]);

beforeAll(async () => {
  await runMigrations(db);
  safePack = await insertPack(false, { description: 'Описание', sortOrder: 2 });
  nsfwPack = await insertPack(true, { name: 'Мръсно тесте', sortOrder: 1 });
  emptyPack = await insertPack(false);
  await db
    .insert(packLocales)
    .values({ packId: Number(safePack), locale: 'en', name: 'Test pack', description: null });
  await insertCard(
    'prompt',
    { packId: safePack, type: 'prompt', pick: 1, text: 'Всяка приказка започва с ___.' },
    'Every story starts with ___.',
  );
  await insertCard('bgOnly', { packId: safePack, type: 'response', text: 'Баба ми на дискотека' });
  await insertCard(
    'translated',
    { packId: safePack, type: 'response', text: 'Шопска салата' },
    'A salad',
  );
  await insertCard('nsfwCard', { packId: safePack, type: 'response', text: 'Секс', nsfw: true });
  await insertCard('retired', { packId: safePack, type: 'response', text: 'Стара', active: false });
  await insertCard('badBlanks', { packId: safePack, type: 'prompt', pick: 2, text: 'Само ___.' });
  await insertCard('inNsfwPack', { packId: nsfwPack, type: 'response', text: 'Пиян чичо' });
  await insertCard('retiredOnly', {
    packId: emptyPack,
    type: 'response',
    text: 'Пенсионер',
    active: false,
  });
});

afterAll(async () => {
  await db.delete(cards).where(inArray(cards.packId, packIds));
  await db.delete(packs).where(inArray(packs.id, packIds));
  await database.close();
});

describe('CardCatalog', () => {
  it('deals active Bulgarian cards from the chosen packs, without NSFW unless asked', async () => {
    const catalog = await CardCatalog.load(db, new RecordingLogger());
    const pool = catalog.poolFor({ locale: 'bg', packIds: [safePack, nsfwPack], nsfw: false });

    expect(pool.prompts).toEqual([
      { id: id('prompt'), text: 'Всяка приказка започва с ___.', pick: 1, draw: 0 },
    ]);
    expect(pool.responses.map((card) => card.id)).toEqual([id('bgOnly'), id('translated')]);
  });

  it('includes NSFW cards and NSFW packs when the room allows them', async () => {
    const catalog = await CardCatalog.load(db, new RecordingLogger());
    const pool = catalog.poolFor({ locale: 'bg', packIds: [safePack, nsfwPack], nsfw: true });

    expect(pool.responses.map((card) => card.id)).toEqual([
      id('bgOnly'),
      id('translated'),
      id('nsfwCard'),
      id('inNsfwPack'),
    ]);
  });

  it('leaves out cards with no translation instead of falling back to Bulgarian', async () => {
    const catalog = await CardCatalog.load(db, new RecordingLogger());
    const pool = catalog.poolFor({ locale: 'en', packIds: [safePack], nsfw: true });

    expect(pool).toEqual({
      prompts: [{ id: id('prompt'), text: 'Every story starts with ___.', pick: 1, draw: 0 }],
      responses: [{ id: id('translated'), text: 'A salad' }],
    });
  });

  it('only deals from the chosen packs, and from every pack when none are chosen', async () => {
    const catalog = await CardCatalog.load(db, new RecordingLogger());

    const onlyNsfwPack = catalog.poolFor({ locale: 'bg', packIds: [nsfwPack], nsfw: true });
    expect(onlyNsfwPack.responses.map((card) => card.id)).toEqual([id('inNsfwPack')]);

    const everyPack = catalog.poolFor({ locale: 'bg', packIds: [], nsfw: true });
    const everyId = everyPack.responses.map((card) => card.id);
    expect(everyId).toEqual(expect.arrayContaining([id('bgOnly'), id('inNsfwPack')]));
  });

  it('skips a prompt whose blanks do not match pick, and logs it', async () => {
    const log = new RecordingLogger();
    const catalog = await CardCatalog.load(db, log);
    const pool = catalog.poolFor({ locale: 'bg', packIds: [safePack], nsfw: true });

    expect(pool.prompts.map((card) => card.id)).not.toContain(id('badBlanks'));
    expect(log.warnings).toContainEqual(
      expect.objectContaining({ cardId: cardIds.badBlanks, locale: 'bg' }),
    );
  });

  it('picks up new cards on reload', async () => {
    const catalog = await CardCatalog.load(db, new RecordingLogger());
    await insertCard('added', { packId: safePack, type: 'response', text: 'Нова карта' });
    await catalog.reload();

    const pool = catalog.poolFor({ locale: 'bg', packIds: [safePack], nsfw: false });
    expect(pool.responses.map((card) => card.id)).toContain(id('added'));
  });

  it('finds an active card by text, ignoring case and punctuation, in its own locale', async () => {
    const catalog = await CardCatalog.load(db, new RecordingLogger());

    expect(catalog.hasCard('bg', 'баба ми на дискотека!')).toBe(true);
    expect(catalog.hasCard('bg', 'Всяка приказка започва с ______')).toBe(true);
    expect(catalog.hasCard('en', 'Баба ми на дискотека')).toBe(false);
    expect(catalog.hasCard('en', 'a salad')).toBe(true);
    expect(catalog.hasCard('bg', 'Стара')).toBe(false);
  });
});

describe('CardCatalog.packsFor', () => {
  const testPacks = (catalog: CardCatalog, locale: 'bg' | 'en') =>
    catalog.packsFor(locale).filter((pack) => packIds.includes(Number(pack.id)));

  it('counts the dealable cards of each pack, sorted by sort order', async () => {
    const catalog = await CardCatalog.load(db, new RecordingLogger());
    const safePool = catalog.poolFor({ locale: 'bg', packIds: [safePack], nsfw: true });

    expect(testPacks(catalog, 'bg')).toEqual([
      {
        id: nsfwPack,
        slug: expect.any(String),
        name: 'Мръсно тесте',
        description: null,
        nsfw: true,
        promptCount: 0,
        responseCount: 1,
      },
      {
        id: safePack,
        slug: expect.any(String),
        name: 'Тестово тесте',
        description: 'Описание',
        nsfw: false,
        promptCount: safePool.prompts.length,
        responseCount: safePool.responses.length,
      },
    ]);
  });

  it('counts only translated cards and uses the translated name, falling back to Bulgarian', async () => {
    const catalog = await CardCatalog.load(db, new RecordingLogger());

    expect(testPacks(catalog, 'en')).toEqual([
      expect.objectContaining({
        id: safePack,
        name: 'Test pack',
        description: 'Описание',
        promptCount: 1,
        responseCount: 1,
      }),
    ]);
  });
});
