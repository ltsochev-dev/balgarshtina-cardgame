import { randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { MIN_ADMIN_PASSWORD_LENGTH } from '../../admin/password';
import { loadEnv } from '../../env';
import { createDatabase } from '../client';
import { runMigrations } from '../migrate';
import { convertLegacyCards } from './legacy-cards';
import { askHidden, askLine, canPrompt } from './prompt';
import { type AdminCredentials, seedAdmin } from './seed-admin';
import { type SeedPack, seedPack } from './seed-pack';

const DEFAULT_ADMIN_EMAIL = 'admin@balgarshtina.local';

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

function generatedPassword(): string {
  const password = randomBytes(18).toString('base64url');
  console.log(`Generated admin password (shown only once, write it down): ${password}`);
  return password;
}

async function askPassword(): Promise<string> {
  for (;;) {
    const password = await askHidden(
      `Admin password (at least ${MIN_ADMIN_PASSWORD_LENGTH} characters, empty to generate one): `,
    );
    if (password === '') return generatedPassword();
    if (password.length < MIN_ADMIN_PASSWORD_LENGTH) {
      console.log(`Too short: use at least ${MIN_ADMIN_PASSWORD_LENGTH} characters.`);
      continue;
    }
    if ((await askHidden('Repeat the password: ')) === password) return password;
    console.log('The passwords do not match.');
  }
}

/** ADMIN_EMAIL / ADMIN_PASSWORD win; otherwise ask in a terminal; otherwise generate a password. */
async function adminCredentials(): Promise<AdminCredentials> {
  const fromEnv = process.env.ADMIN_PASSWORD;
  if (fromEnv !== undefined && fromEnv.length < MIN_ADMIN_PASSWORD_LENGTH) {
    throw new Error(`ADMIN_PASSWORD must be at least ${MIN_ADMIN_PASSWORD_LENGTH} characters`);
  }
  const interactive = canPrompt();
  const email =
    process.env.ADMIN_EMAIL ||
    (interactive && (await askLine(`Admin email [${DEFAULT_ADMIN_EMAIL}]: `))) ||
    DEFAULT_ADMIN_EMAIL;
  const password = fromEnv ?? (interactive ? await askPassword() : generatedPassword());
  return { email, password };
}

const env = loadEnv();
const database = createDatabase(env.DATABASE_URL, (err) => console.error(err));
try {
  await runMigrations(database.db);

  const pack = await basePack();
  const packResult = await seedPack(database.db, pack);
  console.log(
    packResult.status === 'created'
      ? `Pack "${pack.slug}" created with ${packResult.cardCount} cards`
      : `Pack "${pack.slug}" already exists; nothing changed`,
  );

  const adminResult = await seedAdmin(database.db, adminCredentials);
  console.log(
    adminResult.status === 'created'
      ? `Admin user ${adminResult.email} created`
      : 'An admin user already exists; nothing changed',
  );
} finally {
  await database.close();
}
