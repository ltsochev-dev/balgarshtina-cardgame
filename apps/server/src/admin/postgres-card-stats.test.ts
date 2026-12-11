import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createDatabase } from '../db/client';
import {
  insertTestDeck,
  removeTestDeck,
  savedGameIds,
  type TestDeck,
  testGame,
} from '../db/history-test-support';
import { runMigrations } from '../db/migrate';
import { PostgresGameHistory } from '../db/postgres-game-history';
import { PostgresCardStats } from './postgres-card-stats';

const databaseUrl =
  process.env.DATABASE_URL ?? 'postgres://balgarshtina:balgarshtina@localhost:5432/balgarshtina';

const database = createDatabase(databaseUrl, () => {});
const db = database.db;
const stats = new PostgresCardStats(db);
const gameIds: number[] = [];
let deck: TestDeck;

const at = (ids: string[], n: number) => ids[n] as string;

beforeAll(async () => {
  await runMigrations(db);
  deck = await insertTestDeck(db, 3, 6);
  const { prompts, responses } = deck;
  const r = (n: number) => at(responses, n);
  const bulgarian = testGame([
    {
      number: 1,
      judgeId: 'a',
      promptId: at(prompts, 0),
      mode: 'judge',
      winnerIds: ['b'],
      plays: [
        { playerId: 'b', cardIds: [r(0)], won: true, votes: null },
        { playerId: 'c', cardIds: [r(1)], won: false, votes: null },
      ],
    },
    {
      number: 2,
      judgeId: 'b',
      promptId: at(prompts, 1),
      mode: 'judge',
      winnerIds: ['a'],
      plays: [
        { playerId: 'a', cardIds: [r(0), r(2)], won: true, votes: null },
        { playerId: 'c', cardIds: [r(1), r(3)], won: false, votes: null },
      ],
    },
    {
      number: 3,
      judgeId: 'c',
      promptId: at(prompts, 0),
      mode: 'judge',
      winnerIds: [],
      plays: [{ playerId: 'a', cardIds: [r(1)], won: false, votes: null }],
    },
    {
      number: 4,
      judgeId: null,
      promptId: at(prompts, 2),
      mode: 'vote',
      winnerIds: ['a', 'b'],
      plays: [
        { playerId: 'a', cardIds: [r(5), r(4)], won: true, votes: 1 },
        { playerId: 'b', cardIds: [r(3), r(2)], won: true, votes: 1 },
      ],
    },
    {
      number: 5,
      judgeId: null,
      promptId: at(prompts, 2),
      mode: 'vote',
      winnerIds: [],
      plays: [{ playerId: 'c', cardIds: [r(5), r(0)], won: false, votes: 0 }],
    },
  ]);
  const english = testGame(
    [
      {
        number: 1,
        judgeId: 'a',
        promptId: at(prompts, 0),
        mode: 'judge',
        winnerIds: ['c'],
        plays: [
          { playerId: 'b', cardIds: [r(0)], won: false, votes: null },
          { playerId: 'c', cardIds: [r(4)], won: true, votes: null },
        ],
      },
    ],
    'en',
  );
  const history = new PostgresGameHistory(db);
  for (const game of [bulgarian, english]) {
    await history.saveGame(game);
    gameIds.push(...(await savedGameIds(db, game.roomCode)));
  }
});

afterAll(async () => {
  await removeTestDeck(db, deck, gameIds);
  await database.close();
});

describe('PostgresCardStats', () => {
  it('counts plays and wins of response cards in rounds with a winner only, voted ones included', async () => {
    const rows = await stats.responseCounts({ packId: deck.packId, locale: null });
    const byCard = Object.fromEntries(rows.map((row) => [row.cardId, [row.plays, row.wins]]));
    const id = (n: number) => Number(deck.responses[n]);
    expect(byCard).toEqual({
      [id(0)]: [3, 2],
      [id(1)]: [2, 0],
      [id(2)]: [2, 2],
      [id(3)]: [2, 1],
      [id(4)]: [2, 2],
      [id(5)]: [1, 1],
    });
    expect(rows[0]).toMatchObject({ packId: deck.packId, packName: 'История тест', active: true });
    expect(rows[0]?.text).toBe('Отговор 0');
  });

  it('filters by the locale of the games', async () => {
    const rows = await stats.responseCounts({ packId: deck.packId, locale: 'en' });
    const played = rows.filter((row) => row.plays > 0).map((row) => [row.cardId, row.wins]);
    expect(played).toEqual([
      [Number(deck.responses[0]), 0],
      [Number(deck.responses[4]), 1],
    ]);
  });

  it('counts rounds, skips and submissions in decided rounds of prompt cards', async () => {
    const rows = await stats.promptCounts({ packId: deck.packId, locale: null });
    expect(rows.map((row) => [row.pick, row.rounds, row.skipped, row.submissions])).toEqual([
      [1, 3, 1, 4],
      [2, 1, 0, 2],
      [2, 2, 1, 2],
    ]);
  });

  it('lists only the chosen pack, and every pack for the filter', async () => {
    const other = await stats.responseCounts({ packId: deck.packId + 1_000_000, locale: null });
    expect(other).toEqual([]);
    const packs = await stats.packs();
    expect(packs).toContainEqual({
      value: deck.packId,
      label: expect.stringContaining('История тест'),
    });
  });
});
