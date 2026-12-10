import { randomUUID } from 'node:crypto';
import { DEFAULT_SETTINGS } from '@balgarshtina/protocol';
import { asc, eq, inArray } from 'drizzle-orm';
import type { FinishedGame, FinishedGameRound } from '../rooms';
import type { Database } from './client';
import { cards, games, packs } from './schema';

export interface TestDeck {
  packId: number;
  prompts: string[];
  responses: string[];
}

/** A pack of its own, so tests that share the database never count each other's cards. */
export async function insertTestDeck(db: Database, prompts = 2, responses = 6): Promise<TestDeck> {
  const [pack] = await db
    .insert(packs)
    .values({ slug: `test-history-${randomUUID()}`, name: 'История тест' })
    .returning({ id: packs.id });
  if (!pack) throw new Error('No pack inserted');
  const rows = await db
    .insert(cards)
    .values([
      ...Array.from({ length: prompts }, (_, n) => ({
        packId: pack.id,
        type: 'prompt' as const,
        pick: n === 0 ? 1 : 2,
        text: n === 0 ? `Въпрос ${n}: ___.` : `Въпрос ${n}: ___ и ___.`,
      })),
      ...Array.from({ length: responses }, (_, n) => ({
        packId: pack.id,
        type: 'response' as const,
        text: `Отговор ${n}`,
      })),
    ])
    .returning({ id: cards.id, type: cards.type });
  const ids = (type: string) => rows.filter((r) => r.type === type).map((r) => String(r.id));
  return { packId: pack.id, prompts: ids('prompt'), responses: ids('response') };
}

export async function removeTestDeck(db: Database, deck: TestDeck, gameIds: number[] = []) {
  if (gameIds.length > 0) await db.delete(games).where(inArray(games.id, gameIds));
  await db.delete(cards).where(eq(cards.packId, deck.packId));
  await db.delete(packs).where(eq(packs.id, deck.packId));
}

/** Each test game gets its own room code, so a test can find exactly the rows it saved. */
export function testGame(rounds: FinishedGameRound[], locale: 'bg' | 'en' = 'bg'): FinishedGame {
  return {
    roomCode: `test-${randomUUID()}`,
    locale,
    settings: { ...DEFAULT_SETTINGS, locale, scoreLimit: 2 },
    endReason: 'scoreLimit',
    startedAt: Date.UTC(2026, 0, 1, 20, 0),
    endedAt: Date.UTC(2026, 0, 1, 20, 30),
    players: [
      { playerId: 'a', nickname: 'Иван', score: 2, isWinner: true, leftEarly: false },
      { playerId: 'b', nickname: 'Мария', score: 0, isWinner: false, leftEarly: false },
      { playerId: 'c', nickname: 'Петър', score: 0, isWinner: false, leftEarly: true },
    ],
    rounds,
  };
}

export async function savedGameIds(db: Database, roomCode: string): Promise<number[]> {
  const rows = await db
    .select({ id: games.id })
    .from(games)
    .where(eq(games.roomCode, roomCode))
    .orderBy(asc(games.id));
  return rows.map((row) => row.id);
}
