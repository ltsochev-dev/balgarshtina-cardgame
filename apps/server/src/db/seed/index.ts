import { readFile } from 'node:fs/promises';
import { loadEnv } from '../../env';
import { createDatabase } from '../client';
import { runMigrations } from '../migrate';
import { convertLegacyCards } from './legacy-cards';
import { type SeedPack, seedPack } from './seed-pack';

async function basePack(): Promise<SeedPack> {
  const legacy: unknown = JSON.parse(
    await readFile(new URL('./legacy-cards.json', import.meta.url), 'utf8'),
  );
  return {
    slug: 'base',
    name: 'Основно тесте',
    description: null,
    nsfw: false,
    sortOrder: 0,
    cards: convertLegacyCards(legacy),
  };
}

const env = loadEnv();
const database = createDatabase(env.DATABASE_URL, (err) => console.error(err));
try {
  await runMigrations(database.db);
  const pack = await basePack();
  const result = await seedPack(database.db, pack);
  console.log(
    result.status === 'created'
      ? `Pack "${pack.slug}" created with ${result.cardCount} cards`
      : `Pack "${pack.slug}" already exists; nothing changed`,
  );
} finally {
  await database.close();
}
