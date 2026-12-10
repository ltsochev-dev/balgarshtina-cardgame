import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { sql } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { buildApp, DEFAULT_WEB_DIST_DIR, redactPlayerToken } from './app';
import { createDatabase } from './db/client';
import { migrationsFolder } from './db/migrate';
import { loadEnv } from './env';

const databaseUrl =
  process.env.DATABASE_URL ?? 'postgres://balgarshtina:balgarshtina@localhost:5432/balgarshtina';

function testEnv() {
  return loadEnv({ LOG_LEVEL: 'silent', DATABASE_URL: databaseUrl });
}

describe('app', () => {
  it('answers /healthz', async () => {
    const app = await buildApp(testEnv());
    const res = await app.inject({ method: 'GET', url: '/healthz' });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ ok: true });
    await app.close();
  });

  it('applies every migration before it is ready', async () => {
    const app = await buildApp(testEnv());
    await app.close();

    const journal: { entries: unknown[] } = JSON.parse(
      readFileSync(join(migrationsFolder, 'meta', '_journal.json'), 'utf8'),
    );
    const database = createDatabase(databaseUrl, () => {});
    try {
      const result = await database.db.execute<{ count: number }>(
        sql`select count(*)::int as count from drizzle.__drizzle_migrations`,
      );
      expect(result.rows[0]?.count).toBe(journal.entries.length);
    } finally {
      await database.close();
    }
  });
});

describe('DEFAULT_WEB_DIST_DIR', () => {
  it('points at the web app build', () => {
    expect(DEFAULT_WEB_DIST_DIR).toBe(join(import.meta.dirname, '..', '..', 'web', 'dist'));
  });
});

describe('redactPlayerToken', () => {
  it('hides the token in a /ws URL', () => {
    expect(redactPlayerToken('/ws?room=KQZP&token=secret&x=1')).toBe(
      '/ws?room=KQZP&token=[redacted]&x=1',
    );
    expect(redactPlayerToken('/ws?token=secret')).toBe('/ws?token=[redacted]');
  });
});
