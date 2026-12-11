import { randomUUID } from 'node:crypto';
import { PACK_FORMAT, parsePackFileText } from '@balgarshtina/protocol';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createDatabase } from '../client';
import { runMigrations } from '../migrate';
import { cards, packs } from '../schema';
import { readSeedPackFiles, seedPacks } from './seed-packs';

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

const file = {
  name: 'test.pack.json',
  text: JSON.stringify({
    format: PACK_FORMAT,
    version: 1,
    pack: { slug, name: { bg: 'Тестово тесте' } },
    prompts: ['Какво ме поддържа във форма? ___'],
    responses: [{ id: 'r1', text: { bg: 'Секси пилот в Кокпит.' }, nsfw: true }],
  }),
};

describe('seedPacks', () => {
  it('creates a missing pack, then leaves it alone', async () => {
    expect(await seedPacks(database.db, [file])).toEqual([
      { name: 'test.pack.json', slug, status: 'created', cardCount: 2 },
    ]);
    expect(await seedPacks(database.db, [file])).toEqual([
      { name: 'test.pack.json', slug, status: 'exists' },
    ]);
  });

  it('refuses a broken file before writing anything', async () => {
    await expect(
      seedPacks(database.db, [{ name: 'broken.pack.json', text: '{"format":' }]),
    ).rejects.toThrow('broken.pack.json');
  });
});

describe('the committed seed packs', () => {
  it('are valid pack files, and base is the rewritten starter pack', async () => {
    const files = await readSeedPackFiles();
    expect(files.map((seed) => seed.name)).toContain('base.pack.json');
    for (const seed of files) expect(parsePackFileText(seed.text).ok).toBe(true);

    const base = parsePackFileText(
      files.find((seed) => seed.name === 'base.pack.json')?.text ?? '',
    );
    if (!base.ok) throw new Error(base.errors.join('\n'));
    expect(base.file.pack).toMatchObject({ slug: 'base', name: { bg: 'Основно тесте' } });
    expect(base.file.prompts).toHaveLength(84);
    expect(base.file.responses).toHaveLength(238);
    expect([...base.file.prompts, ...base.file.responses].filter((c) => c.nsfw)).toHaveLength(9);
    expect(base.file.prompts.every((card) => /^base-p\d{3}$/.test(card.id ?? ''))).toBe(true);
    expect(base.file.responses.every((card) => /^base-r\d{3}$/.test(card.id ?? ''))).toBe(true);
    expect(base.file.prompts[0]).toEqual({
      id: 'base-p001',
      text: { bg: 'Какво ме държи буден в 3 сутринта? ___' },
      draw: 0,
    });
  });
});
