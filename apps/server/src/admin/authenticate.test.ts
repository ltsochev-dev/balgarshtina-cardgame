import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createDatabase } from '../db/client';
import { runMigrations } from '../db/migrate';
import { adminUsers } from '../db/schema';
import { authenticateAdmin } from './authenticate';
import { hashPassword } from './password';

const databaseUrl =
  process.env.DATABASE_URL ?? 'postgres://balgarshtina:balgarshtina@localhost:5432/balgarshtina';

const database = createDatabase(databaseUrl, () => {});

beforeAll(() => runMigrations(database.db));
afterAll(() => database.close());

class RolledBack extends Error {}

describe('authenticateAdmin', () => {
  it('accepts the right password for an email in any case, and nothing else', async () => {
    await expect(
      database.db.transaction(async (tx) => {
        const email = `${randomUUID()}@test.local`;
        const [admin] = await tx
          .insert(adminUsers)
          .values({ email, passwordHash: await hashPassword('correct horse battery') })
          .returning();

        expect(
          await authenticateAdmin(tx, ` ${email.toUpperCase()} `, 'correct horse battery'),
        ).toEqual({
          id: admin?.id,
          email,
        });
        expect(await authenticateAdmin(tx, email, 'wrong password')).toBeNull();
        expect(await authenticateAdmin(tx, `nobody-${email}`, 'correct horse battery')).toBeNull();
        throw new RolledBack();
      }),
    ).rejects.toBeInstanceOf(RolledBack);
  });
});
