import { randomUUID } from 'node:crypto';
import {
  PACK_FORMAT,
  type PackFile,
  type PackFileInput,
  parsePackFile,
} from '@balgarshtina/protocol';
import { asc, eq, inArray } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createDatabase } from '../db/client';
import { runMigrations } from '../db/migrate';
import { cardLocales, cards, packLocales, packs } from '../db/schema';
import { exportPack } from './pack-export';
import { importPack, type PackImportResult } from './pack-import';
import { summarizePlan } from './pack-plan';

const databaseUrl =
  process.env.DATABASE_URL ?? 'postgres://balgarshtina:balgarshtina@localhost:5432/balgarshtina';

const database = createDatabase(databaseUrl, () => {});
const db = database.db;
const slugs: string[] = [];

beforeAll(() => runMigrations(database.db));
afterAll(async () => {
  const rows = await db.select({ id: packs.id }).from(packs).where(inArray(packs.slug, slugs));
  const ids = rows.map((row) => row.id);
  if (ids.length > 0) {
    await db.delete(cards).where(inArray(cards.packId, ids));
    await db.delete(packs).where(inArray(packs.id, ids));
  }
  await database.close();
});

function newSlug(): string {
  const slug = `test-import-${randomUUID()}`;
  slugs.push(slug);
  return slug;
}

function parse(input: PackFileInput): PackFile {
  const result = parsePackFile(input);
  if (!result.ok) throw new Error(result.errors.join('\n'));
  return result.file;
}

function packFile(slug: string, overrides: Partial<PackFileInput> = {}): PackFile {
  return parse({
    format: PACK_FORMAT,
    version: 1,
    pack: { slug, name: { bg: 'Офисът', en: 'The Office' }, description: { bg: 'Срещи.' } },
    prompts: [
      { id: 'p1', text: { bg: 'Шефът каза: ___.', en: 'The boss said: ___.' } },
      { id: 'p2', text: { bg: '___ + ___ = оценка.' }, draw: 1, nsfw: true },
    ],
    responses: [{ id: 'r1', text: { bg: 'Кафемашината' } }, 'Колега, който отговаря на всички'],
    ...overrides,
  });
}

function planOf(result: PackImportResult) {
  if (result.status === 'exists') throw new Error(`pack ${result.slug} exists`);
  return result.plan;
}

async function packRow(slug: string) {
  const pack = await db.query.packs.findFirst({
    where: eq(packs.slug, slug),
    with: {
      locales: { columns: { locale: true, name: true, description: true } },
      cards: {
        orderBy: asc(cards.id),
        columns: {
          id: true,
          importId: true,
          type: true,
          text: true,
          pick: true,
          draw: true,
          nsfw: true,
          active: true,
        },
        with: { locales: { columns: { locale: true, text: true } } },
      },
    },
  });
  if (!pack) throw new Error(`no pack ${slug}`);
  return pack;
}

const update = { update: true, dryRun: false };
const create = { update: false, dryRun: false };

describe('importPack', () => {
  it('creates a pack with its cards, translations and assigned ids', async () => {
    const slug = newSlug();
    const result = await importPack(db, packFile(slug), create);
    expect(result.status).toBe('imported');

    const pack = await packRow(slug);
    expect(pack).toMatchObject({ name: 'Офисът', description: 'Срещи.', nsfw: false });
    expect(pack.locales).toEqual([{ locale: 'en', name: 'The Office', description: null }]);
    expect(pack.cards.map(({ id: _id, ...card }) => card)).toEqual([
      {
        importId: 'p1',
        type: 'prompt',
        text: 'Шефът каза: ___.',
        pick: 1,
        draw: 0,
        nsfw: false,
        active: true,
        locales: [{ locale: 'en', text: 'The boss said: ___.' }],
      },
      {
        importId: 'p2',
        type: 'prompt',
        text: '___ + ___ = оценка.',
        pick: 2,
        draw: 1,
        nsfw: true,
        active: true,
        locales: [],
      },
      {
        importId: 'r1',
        type: 'response',
        text: 'Кафемашината',
        pick: null,
        draw: 0,
        nsfw: false,
        active: true,
        locales: [],
      },
      {
        importId: 'r2',
        type: 'response',
        text: 'Колега, който отговаря на всички',
        pick: null,
        draw: 0,
        nsfw: false,
        active: true,
        locales: [],
      },
    ]);
  });

  it('refuses an existing slug unless asked to update', async () => {
    const slug = newSlug();
    await importPack(db, packFile(slug), create);
    expect(await importPack(db, packFile(slug), create)).toEqual({ status: 'exists', slug });
  });

  it('writes nothing on a dry run', async () => {
    const slug = newSlug();
    const result = await importPack(db, packFile(slug), { update: false, dryRun: true });
    expect(result.status).toBe('planned');
    expect(summarizePlan(planOf(result)).added).toBe(4);
    expect(await db.select().from(packs).where(eq(packs.slug, slug))).toEqual([]);
  });

  it('writes nothing when the plan has errors', async () => {
    const slug = newSlug();
    await importPack(db, packFile(slug), create);
    const result = await importPack(
      db,
      packFile(slug, { prompts: [], responses: [{ id: 'p1', text: { bg: 'Кафе' } }] }),
      update,
    );
    expect(result.status).toBe('refused');
    const pack = await packRow(slug);
    expect(pack.cards.filter((card) => card.active)).toHaveLength(4);
  });

  it('updates the pack from the file: fields, cards, translations, retiring and reactivating', async () => {
    const slug = newSlug();
    await importPack(db, packFile(slug), create);
    const before = await packRow(slug);
    const [adminMade] = await db
      .insert(cards)
      .values({ packId: before.id, type: 'response', text: 'Карта от админа' })
      .returning({ id: cards.id });
    const r1 = before.cards.find((card) => card.importId === 'r1');
    if (!r1) throw new Error('r1 missing');
    await db.update(cards).set({ active: false }).where(eq(cards.id, r1.id));

    const result = await importPack(
      db,
      packFile(slug, {
        pack: {
          slug,
          name: { bg: 'Офис', en: 'Office' },
          nsfw: true,
          sortOrder: 5,
        },
        prompts: [{ id: 'p1', text: { bg: 'Шефът каза: ___!' }, draw: 2, nsfw: false }],
        responses: [
          { id: 'r1', text: { bg: 'Кафемашината', en: 'The coffee machine' } },
          'колега, който отговаря на всички',
          { id: 'r9', text: { bg: 'Нова карта' } },
        ],
      }),
      update,
    );
    expect(result.status).toBe('imported');
    const { warnings: _otherTestPacks, ...summary } = summarizePlan(planOf(result));
    expect(summary).toEqual({ added: 1, changed: 2, retired: 1, unchanged: 1, errors: 0 });

    const after = await packRow(slug);
    expect(after).toMatchObject({ name: 'Офис', description: null, nsfw: true, sortOrder: 5 });
    expect(after.locales).toEqual([{ locale: 'en', name: 'Office', description: null }]);
    const byImportId = new Map(after.cards.map((card) => [card.importId, card]));
    expect(byImportId.get('p1')).toMatchObject({
      text: 'Шефът каза: ___!',
      draw: 2,
      nsfw: false,
      active: true,
      locales: [],
    });
    expect(byImportId.get('p2')).toMatchObject({ active: false });
    expect(byImportId.get('r1')).toMatchObject({
      active: true,
      nsfw: true,
      locales: [{ locale: 'en', text: 'The coffee machine' }],
    });
    expect(byImportId.get('r2')).toMatchObject({ active: true, nsfw: false });
    expect(byImportId.get('r9')).toMatchObject({ text: 'Нова карта', nsfw: true });
    expect(after.cards.find((card) => card.id === adminMade?.id)).toMatchObject({
      importId: null,
      active: true,
    });
  });
});

describe('exportPack', () => {
  it('returns null for an unknown slug', async () => {
    expect(await exportPack(db, `missing-${randomUUID()}`)).toBeNull();
  });

  it('writes active cards with ids, saving c<dbId> for cards that had none', async () => {
    const slug = newSlug();
    await importPack(db, packFile(slug), create);
    const pack = await packRow(slug);
    const [adminMade, clash] = await db
      .insert(cards)
      .values([
        { packId: pack.id, type: 'prompt', text: 'От   админа ____', pick: 1, draw: 1 },
        { packId: pack.id, type: 'response', text: 'Втора', nsfw: true },
      ])
      .returning({ id: cards.id });
    if (!adminMade || !clash) throw new Error('no cards inserted');
    await db
      .update(cards)
      .set({ importId: `c${clash.id}`, active: false })
      .where(eq(cards.importId, 'p2'));
    await db.update(cards).set({ importId: null }).where(eq(cards.id, clash.id));
    await db.insert(cardLocales).values({ cardId: adminMade.id, locale: 'en', text: 'Admin ___' });

    const exported = await exportPack(db, slug, {
      schemaUrl: 'https://example.com/pack.schema.json',
    });
    expect(exported).toEqual({
      $schema: 'https://example.com/pack.schema.json',
      format: PACK_FORMAT,
      version: 1,
      pack: {
        slug,
        name: { bg: 'Офисът', en: 'The Office' },
        description: { bg: 'Срещи.' },
        nsfw: false,
        sortOrder: 0,
      },
      prompts: [
        { id: 'p1', text: { bg: 'Шефът каза: ___.', en: 'The boss said: ___.' } },
        { id: `c${adminMade.id}`, text: { bg: 'От админа ___', en: 'Admin ___' }, draw: 1 },
      ],
      responses: [
        { id: 'r1', text: { bg: 'Кафемашината' } },
        { id: 'r2', text: { bg: 'Колега, който отговаря на всички' } },
        { id: `c${clash.id}-2`, text: { bg: 'Втора' }, nsfw: true },
      ],
    });

    const saved = await db
      .select({ importId: cards.importId })
      .from(cards)
      .where(inArray(cards.id, [adminMade.id, clash.id]))
      .orderBy(asc(cards.id));
    expect(saved).toEqual([{ importId: `c${adminMade.id}` }, { importId: `c${clash.id}-2` }]);

    if (!exported) throw new Error('nothing exported');
    const reimport = await importPack(db, parse(exported), { update: true, dryRun: true });
    expect(summarizePlan(planOf(reimport))).toEqual({
      added: 0,
      changed: 0,
      retired: 0,
      unchanged: 5,
      warnings: 0,
      errors: 0,
    });
    expect(planOf(reimport).packChanges).toEqual([]);
  });

  it('round-trips pack translations and an NSFW pack', async () => {
    const slug = newSlug();
    await importPack(
      db,
      packFile(slug, {
        pack: {
          slug,
          name: { bg: 'Тъмно' },
          description: { en: 'Dark.' },
          nsfw: true,
          sortOrder: -2,
        },
        responses: [{ id: 'r1', text: { bg: 'Мрак' }, nsfw: false }],
      }),
      create,
    );
    const exported = await exportPack(db, slug);
    expect(exported?.pack).toEqual({
      slug,
      name: { bg: 'Тъмно' },
      description: { en: 'Dark.' },
      nsfw: true,
      sortOrder: -2,
    });
    expect(exported?.responses).toEqual([{ id: 'r1', text: { bg: 'Мрак' }, nsfw: false }]);
    if (!exported) throw new Error('nothing exported');
    const reimport = await importPack(db, parse(exported), { update: true, dryRun: true });
    expect(planOf(reimport).packChanges).toEqual([]);
    expect(summarizePlan(planOf(reimport)).changed).toBe(0);
    const locales = await db
      .select({ locale: packLocales.locale, name: packLocales.name })
      .from(packLocales)
      .innerJoin(packs, eq(packs.id, packLocales.packId))
      .where(eq(packs.slug, slug));
    expect(locales).toEqual([{ locale: 'en', name: null }]);
  });
});
