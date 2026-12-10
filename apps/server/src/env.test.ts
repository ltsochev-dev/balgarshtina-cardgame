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
});
