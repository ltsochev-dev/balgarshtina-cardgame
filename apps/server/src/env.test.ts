import { describe, expect, it } from 'vitest';
import { loadEnv } from './env';

describe('loadEnv', () => {
  it('accepts postgres:// and postgresql:// database URLs', () => {
    expect(loadEnv({ DATABASE_URL: 'postgres://u:p@localhost:5432/db' }).DATABASE_URL).toBe(
      'postgres://u:p@localhost:5432/db',
    );
    expect(() =>
      loadEnv({ DATABASE_URL: 'postgresql://u:p@host/db?sslmode=require' }),
    ).not.toThrow();
  });

  it('refuses to start without a Postgres DATABASE_URL', () => {
    expect(() => loadEnv({})).toThrow();
    expect(() => loadEnv({ DATABASE_URL: 'mysql://u:p@localhost/db' })).toThrow();
    expect(() => loadEnv({ DATABASE_URL: 'not a url' })).toThrow();
  });

  it('takes an admin cookie secret only if it is at least 32 characters', () => {
    const DATABASE_URL = 'postgres://u:p@localhost:5432/db';
    expect(loadEnv({ DATABASE_URL }).ADMIN_COOKIE_SECRET).toBeUndefined();
    expect(() => loadEnv({ DATABASE_URL, ADMIN_COOKIE_SECRET: 'short' })).toThrow();
    const secret = 'x'.repeat(32);
    expect(loadEnv({ DATABASE_URL, ADMIN_COOKIE_SECRET: secret }).ADMIN_COOKIE_SECRET).toBe(secret);
  });
});
