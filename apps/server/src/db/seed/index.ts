import { randomBytes } from 'node:crypto';
import { MIN_ADMIN_PASSWORD_LENGTH } from '../../admin/password';
import { loadEnv } from '../../env';
import { createDatabase } from '../client';
import { runMigrations } from '../migrate';
import { askHidden, askLine, canPrompt } from './prompt';
import { type AdminCredentials, seedAdmin } from './seed-admin';
import { readSeedPackFiles, seedPacks } from './seed-packs';

const DEFAULT_ADMIN_EMAIL = 'admin@balgarshtina.local';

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

  for (const result of await seedPacks(database.db, await readSeedPackFiles())) {
    console.log(
      result.status === 'created'
        ? `Pack "${result.slug}" created from ${result.name} with ${result.cardCount} cards`
        : `Pack "${result.slug}" already exists; ${result.name} changed nothing`,
    );
  }

  const adminResult = await seedAdmin(database.db, adminCredentials);
  console.log(
    adminResult.status === 'created'
      ? `Admin user ${adminResult.email} created`
      : 'An admin user already exists; nothing changed',
  );
} finally {
  await database.close();
}
