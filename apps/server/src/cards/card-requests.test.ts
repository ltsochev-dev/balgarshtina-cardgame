import { randomUUID } from 'node:crypto';
import { eq, inArray } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createDatabase } from '../db/client';
import { runMigrations } from '../db/migrate';
import { cardRequests } from '../db/schema';
import { type ExistingCards, PostgresCardRequests } from './card-requests';
import { cardMatchKey } from './match-key';

const databaseUrl =
  process.env.DATABASE_URL ?? 'postgres://balgarshtina:balgarshtina@localhost:5432/balgarshtina';

const database = createDatabase(databaseUrl, () => {});
const db = database.db;
const usedKeys: string[] = [];

const noCards: ExistingCards = { hasCard: () => false };

function uniqueText(prefix: string): string {
  const text = `${prefix} ${randomUUID()}`;
  usedKeys.push(cardMatchKey(text));
  return text;
}

beforeAll(() => runMigrations(db));
afterAll(async () => {
  await db.delete(cardRequests).where(inArray(cardRequests.matchKey, usedKeys));
  await database.close();
});

describe('PostgresCardRequests', () => {
  it('saves a pending prompt with pick counted from its blanks', async () => {
    const text = uniqueText('___ и ___ влизат в бар');

    const result = await new PostgresCardRequests(db, noCards).submit({
      type: 'prompt',
      text,
      nsfw: true,
      authorName: 'Мария',
    });

    expect(result).toEqual({ ok: true });
    const [row] = await db
      .select()
      .from(cardRequests)
      .where(eq(cardRequests.matchKey, cardMatchKey(text)));
    expect(row).toMatchObject({
      type: 'prompt',
      pick: 2,
      text,
      locale: 'bg',
      nsfw: true,
      authorName: 'Мария',
      status: 'pending',
      cardId: null,
    });
  });

  it('refuses a suggestion that was already made, ignoring case and punctuation', async () => {
    const requests = new PostgresCardRequests(db, noCards);
    const text = uniqueText('Пиян чичо');
    await requests.submit({ type: 'response', text, nsfw: false });

    const again = await requests.submit({
      type: 'response',
      text: `${text.toUpperCase()}!`,
      nsfw: false,
    });

    expect(again).toEqual({ ok: false, error: 'CARD_EXISTS' });
  });

  it('refuses a card that is already in the catalog without saving it', async () => {
    const text = uniqueText('Шопска салата');
    const requests = new PostgresCardRequests(db, { hasCard: (locale) => locale === 'bg' });

    expect(await requests.submit({ type: 'response', text, nsfw: false })).toEqual({
      ok: false,
      error: 'CARD_EXISTS',
    });
    const rows = await db
      .select()
      .from(cardRequests)
      .where(eq(cardRequests.matchKey, cardMatchKey(text)));
    expect(rows).toEqual([]);
  });
});
