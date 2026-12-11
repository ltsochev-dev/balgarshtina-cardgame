import { randomUUID } from 'node:crypto';
import { Adapter, Database as SqlDatabase, Resource as SqlResource } from '@adminjs/sql';
import AdminJS, { type ActionContext, type ActionRequest, ViewHelpers } from 'adminjs';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createDatabase } from '../db/client';
import { runMigrations } from '../db/migrate';
import { cards, packs } from '../db/schema';
import { adminResources } from './resources';

AdminJS.registerAdapter({ Database: SqlDatabase, Resource: SqlResource });

const databaseUrl =
  process.env.DATABASE_URL ?? 'postgres://balgarshtina:balgarshtina@localhost:5432/balgarshtina';

const database = createDatabase(databaseUrl, () => {});
const slug = `test-export-${randomUUID()}`;
let tables: Awaited<ReturnType<Adapter['init']>>;
let admin: AdminJS;
let packId = 0;
let cardId = 0;

beforeAll(async () => {
  await runMigrations(database.db);
  tables = await new Adapter('postgresql', {
    connectionString: databaseUrl,
    database: new URL(databaseUrl).pathname.slice(1),
  }).init();
  admin = new AdminJS({
    resources: adminResources({
      tables,
      db: database.db,
      reloadCatalog: async () => {},
      log: { error: () => {} },
    }),
  });
  const [pack] = await database.db
    .insert(packs)
    .values({ slug, name: 'Експорт' })
    .returning({ id: packs.id });
  if (!pack) throw new Error('no pack');
  packId = pack.id;
  const [card] = await database.db
    .insert(cards)
    .values({ packId, type: 'response', text: 'Карта' })
    .returning({ id: cards.id });
  if (!card) throw new Error('no card');
  cardId = card.id;
});

afterAll(async () => {
  await database.db.delete(cards).where(eq(cards.packId, packId));
  await database.db.delete(packs).where(eq(packs.id, packId));
  await tables.table('packs').knex.destroy();
  await database.close();
});

describe('the Експорт action on packs', () => {
  it('returns the pack file and saves the ids it filled in', async () => {
    const resource = admin.findResource('packs');
    const record = await resource.findOne(String(packId));
    if (!record) throw new Error('no record');
    const action = resource.decorate().actions.exportPack;
    if (!action) throw new Error('no exportPack action');
    const currentAdmin = { email: 'admin@test.local' };
    const context = {
      resource,
      record,
      currentAdmin,
      action,
      h: new ViewHelpers(),
      _admin: admin,
    } as unknown as ActionContext;
    const request = {
      method: 'post',
      params: { resourceId: 'packs', recordId: String(packId), action: 'exportPack' },
      payload: { schemaUrl: 'https://example.com/pack.schema.json' },
    } as ActionRequest;

    const response = (await action.handler(request, {}, context)) as { file?: unknown };
    expect(response.file).toMatchObject({
      $schema: 'https://example.com/pack.schema.json',
      pack: { slug, name: { bg: 'Експорт' } },
      responses: [{ id: `c${cardId}`, text: { bg: 'Карта' } }],
    });
    const [saved] = await database.db
      .select({ importId: cards.importId })
      .from(cards)
      .where(eq(cards.id, cardId));
    expect(saved?.importId).toBe(`c${cardId}`);
  });
});
