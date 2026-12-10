import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { verifyPassword } from '../../admin/password';
import { createDatabase } from '../client';
import { runMigrations } from '../migrate';
import { adminUsers } from '../schema';
import { seedAdmin } from './seed-admin';

const databaseUrl =
  process.env.DATABASE_URL ?? 'postgres://balgarshtina:balgarshtina@localhost:5432/balgarshtina';

const database = createDatabase(databaseUrl, () => {});

beforeAll(() => runMigrations(database.db));
afterAll(() => database.close());

class RolledBack extends Error {}

/** Runs against an empty admin_users table inside a transaction that is always rolled back. */
async function withNoAdmins(test: Parameters<typeof database.db.transaction>[0]) {
  await expect(
    database.db.transaction(async (tx) => {
      await tx.delete(adminUsers);
      await test(tx);
      throw new RolledBack();
    }),
  ).rejects.toBeInstanceOf(RolledBack);
}

describe('seedAdmin', () => {
  it('creates the first admin with an argon2 hash, then never asks again', async () => {
    await withNoAdmins(async (tx) => {
      const credentials = vi.fn(async () => ({
        email: ' Admin@Example.com ',
        password: 'a long enough password',
      }));

      expect(await seedAdmin(tx, credentials)).toEqual({
        status: 'created',
        email: 'admin@example.com',
      });
      expect(await seedAdmin(tx, credentials)).toEqual({ status: 'exists' });
      expect(credentials).toHaveBeenCalledTimes(1);

      const rows = await tx.select().from(adminUsers);
      expect(rows).toHaveLength(1);
      expect(rows[0]?.passwordHash).toMatch(/^\$argon2id\$/);
      expect(await verifyPassword(rows[0]?.passwordHash ?? '', 'a long enough password')).toBe(
        true,
      );
    });
  });
});
