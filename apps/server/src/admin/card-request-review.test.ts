import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { cardMatchKey } from '../cards/match-key';
import { createDatabase } from '../db/client';
import { runMigrations } from '../db/migrate';
import { adminUsers, cardRequests, cards, packs } from '../db/schema';
import { approveCardRequest, rejectCardRequest } from './card-request-review';

const databaseUrl =
  process.env.DATABASE_URL ?? 'postgres://balgarshtina:balgarshtina@localhost:5432/balgarshtina';

const database = createDatabase(databaseUrl, () => {});

beforeAll(() => runMigrations(database.db));
afterAll(() => database.close());

class RolledBack extends Error {}

type Tx = Parameters<Parameters<typeof database.db.transaction>[0]>[0];

/** Each test runs in a transaction that is always rolled back, so it leaves no rows behind. */
async function rolledBack(test: (tx: Tx) => Promise<void>) {
  await expect(
    database.db.transaction(async (tx) => {
      await test(tx);
      throw new RolledBack();
    }),
  ).rejects.toBeInstanceOf(RolledBack);
}

async function fixtures(tx: Tx, type: 'prompt' | 'response', text: string) {
  const [pack] = await tx
    .insert(packs)
    .values({ slug: `test-${randomUUID()}`, name: 'Тест' })
    .returning();
  const [admin] = await tx
    .insert(adminUsers)
    .values({ email: `${randomUUID()}@test.local`, passwordHash: 'x' })
    .returning();
  const [request] = await tx
    .insert(cardRequests)
    .values({
      type,
      pick: type === 'prompt' ? 1 : null,
      text,
      matchKey: cardMatchKey(`${text} ${randomUUID()}`),
    })
    .returning();
  if (!pack || !admin || !request) throw new Error('fixtures were not inserted');
  return { pack, admin, request };
}

describe('approveCardRequest', () => {
  it('creates the card with the edited text and marks the suggestion approved', async () => {
    await rolledBack(async (tx) => {
      const { pack, admin, request } = await fixtures(tx, 'prompt', 'Какво има в ___');
      const result = await approveCardRequest(tx, {
        requestId: request.id,
        adminId: admin.id,
        packId: pack.id,
        text: 'Какво има в ___ и ___?',
        draw: '1',
        nsfw: true,
      });
      if (!result.ok) throw new Error(result.error);

      const [card] = await tx.select().from(cards).where(eq(cards.id, result.cardId));
      expect(card).toMatchObject({
        packId: pack.id,
        type: 'prompt',
        text: 'Какво има в ___ и ___?',
        pick: 2,
        draw: 1,
        nsfw: true,
        active: true,
      });
      const [reviewed] = await tx
        .select()
        .from(cardRequests)
        .where(eq(cardRequests.id, request.id));
      expect(reviewed).toMatchObject({
        status: 'approved',
        text: 'Какво има в ___',
        nsfw: true,
        cardId: result.cardId,
        reviewedBy: admin.id,
      });
      expect(reviewed?.reviewedAt).toBeInstanceOf(Date);

      expect(
        await approveCardRequest(tx, {
          requestId: request.id,
          adminId: admin.id,
          packId: pack.id,
          text: 'Какво има в ___',
          draw: 0,
          nsfw: false,
        }),
      ).toEqual({ ok: false, error: 'NOT_PENDING' });
    });
  });

  it('refuses an invalid card or a missing pack and leaves the suggestion pending', async () => {
    await rolledBack(async (tx) => {
      const { pack, admin, request } = await fixtures(tx, 'response', 'Баба ми');
      const base = { requestId: request.id, adminId: admin.id, draw: 0, nsfw: false };
      expect(await approveCardRequest(tx, { ...base, packId: pack.id, text: 'Баба ___' })).toEqual({
        ok: false,
        error: 'INVALID_CARD',
        fields: { text: expect.any(String) },
      });
      expect(await approveCardRequest(tx, { ...base, packId: -1, text: 'Баба ми' })).toEqual({
        ok: false,
        error: 'PACK_NOT_FOUND',
      });
      const [row] = await tx.select().from(cardRequests).where(eq(cardRequests.id, request.id));
      expect(row?.status).toBe('pending');
    });
  });
});

describe('rejectCardRequest', () => {
  it('marks a pending suggestion rejected with the note, once', async () => {
    await rolledBack(async (tx) => {
      const { admin, request } = await fixtures(tx, 'response', 'Скучна карта');
      const rejection = { requestId: request.id, adminId: admin.id, note: '  Не е смешно ' };
      expect(await rejectCardRequest(tx, rejection)).toEqual({ ok: true });
      const [row] = await tx.select().from(cardRequests).where(eq(cardRequests.id, request.id));
      expect(row).toMatchObject({
        status: 'rejected',
        reviewNote: 'Не е смешно',
        reviewedBy: admin.id,
      });
      expect(await rejectCardRequest(tx, rejection)).toEqual({ ok: false, error: 'NOT_PENDING' });
    });
  });
});
