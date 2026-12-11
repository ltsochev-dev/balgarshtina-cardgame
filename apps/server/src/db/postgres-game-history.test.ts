import { asc, eq, inArray } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createDatabase } from './client';
import {
  insertTestDeck,
  removeTestDeck,
  savedGameIds,
  type TestDeck,
  testGame,
} from './history-test-support';
import { runMigrations } from './migrate';
import { databaseCardId, PostgresGameHistory } from './postgres-game-history';
import { gamePlayers, games, plays, rounds } from './schema';

const databaseUrl =
  process.env.DATABASE_URL ?? 'postgres://balgarshtina:balgarshtina@localhost:5432/balgarshtina';

const database = createDatabase(databaseUrl, () => {});
const db = database.db;
const history = new PostgresGameHistory(db);
const gameIds: number[] = [];
let deck: TestDeck;

beforeAll(async () => {
  await runMigrations(db);
  deck = await insertTestDeck(db);
});

afterAll(async () => {
  await removeTestDeck(db, deck, gameIds);
  await database.close();
});

const card = (ids: string[], n: number) => ids[n] as string;

describe('databaseCardId', () => {
  it('accepts catalog ids and refuses anything else', () => {
    expect(databaseCardId('42')).toBe(42);
    for (const bad of ['p1', '0', '-3', '1.5', '', '99999999999999999999']) {
      expect(() => databaseCardId(bad)).toThrow();
    }
  });
});

describe('PostgresGameHistory', () => {
  it('saves a game with its players, rounds and plays', async () => {
    const { prompts, responses } = deck;
    const game = testGame([
      {
        number: 1,
        judgeId: 'a',
        promptId: card(prompts, 0),
        mode: 'judge',
        winnerIds: ['b'],
        plays: [
          { playerId: 'b', cardIds: [card(responses, 0)], won: true, votes: null },
          { playerId: 'c', cardIds: [card(responses, 1)], won: false, votes: null },
        ],
      },
      {
        number: 2,
        judgeId: 'b',
        promptId: card(prompts, 1),
        mode: 'judge',
        winnerIds: [],
        plays: [
          {
            playerId: 'a',
            cardIds: [card(responses, 3), card(responses, 2)],
            won: false,
            votes: null,
          },
        ],
      },
    ]);
    await history.saveGame(game);
    const [gameId] = await savedGameIds(db, game.roomCode);
    if (gameId === undefined) throw new Error('The game was not saved');
    gameIds.push(gameId);

    const [saved] = await db.select().from(games).where(eq(games.id, gameId));
    expect(saved).toMatchObject({
      locale: 'bg',
      endReason: 'scoreLimit',
      settings: game.settings,
      startedAt: new Date(game.startedAt),
      endedAt: new Date(game.endedAt),
    });

    const players = await db
      .select()
      .from(gamePlayers)
      .where(eq(gamePlayers.gameId, gameId))
      .orderBy(asc(gamePlayers.id));
    expect(players.map((p) => [p.playerId, p.nickname, p.score, p.isWinner, p.leftEarly])).toEqual([
      ['a', 'Иван', 2, true, false],
      ['b', 'Мария', 0, false, false],
      ['c', 'Петър', 0, false, true],
    ]);
    const rowOf = new Map(players.map((p) => [p.playerId, p.id]));

    const savedRounds = await db
      .select()
      .from(rounds)
      .where(eq(rounds.gameId, gameId))
      .orderBy(asc(rounds.number));
    expect(
      savedRounds.map((r) => [r.number, r.mode, r.judgeId, r.promptCardId, r.winnerId]),
    ).toEqual([
      [1, 'judge', rowOf.get('a'), Number(prompts[0]), rowOf.get('b')],
      [2, 'judge', rowOf.get('b'), Number(prompts[1]), null],
    ]);

    const savedPlays = await db
      .select()
      .from(plays)
      .where(
        inArray(
          plays.roundId,
          savedRounds.map((r) => r.id),
        ),
      )
      .orderBy(asc(plays.id));
    expect(savedPlays.map((p) => [p.gamePlayerId, p.cardIds, p.won, p.votes])).toEqual([
      [rowOf.get('b'), [Number(responses[0])], true, null],
      [rowOf.get('c'), [Number(responses[1])], false, null],
      [rowOf.get('a'), [Number(responses[3]), Number(responses[2])], false, null],
    ]);
  });

  it('saves a voted round without a judge: winners are the plays with won, winner_id stays empty', async () => {
    const { prompts, responses } = deck;
    const game = testGame([
      {
        number: 1,
        judgeId: null,
        promptId: card(prompts, 0),
        mode: 'vote',
        winnerIds: ['a', 'b'],
        plays: [
          { playerId: 'a', cardIds: [card(responses, 0)], won: true, votes: 1 },
          { playerId: 'b', cardIds: [card(responses, 1)], won: true, votes: 1 },
          { playerId: 'c', cardIds: [card(responses, 2)], won: false, votes: 0 },
        ],
      },
    ]);
    await history.saveGame(game);
    const [gameId] = await savedGameIds(db, game.roomCode);
    if (gameId === undefined) throw new Error('The game was not saved');
    gameIds.push(gameId);

    const [round] = await db.select().from(rounds).where(eq(rounds.gameId, gameId));
    expect(round).toMatchObject({ mode: 'vote', judgeId: null, winnerId: null });
    const savedPlays = await db
      .select()
      .from(plays)
      .where(eq(plays.roundId, round?.id ?? -1))
      .orderBy(asc(plays.id));
    expect(savedPlays.map((p) => [p.won, p.votes])).toEqual([
      [true, 1],
      [true, 1],
      [false, 0],
    ]);
  });

  it('saves a game that ended before its first round', async () => {
    const game = { ...testGame([]), endReason: 'promptsExhausted' as const };
    await history.saveGame(game);
    const ids = await savedGameIds(db, game.roomCode);
    gameIds.push(...ids);
    expect(ids).toHaveLength(1);
  });

  it('writes nothing when a part of the game cannot be saved', async () => {
    const game = testGame([
      { number: 1, judgeId: 'a', promptId: 'p1', mode: 'judge', winnerIds: [], plays: [] },
    ]);
    await expect(history.saveGame(game)).rejects.toThrow();
    expect(await savedGameIds(db, game.roomCode)).toEqual([]);
  });
});
