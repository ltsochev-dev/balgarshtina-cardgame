import { describe, expect, it } from 'vitest';
import {
  currentRound,
  lobby,
  makePool,
  ok,
  started,
  submitAll,
  submitFor,
  winRound,
} from './test-support';

const noReactions = { laugh: 0, fire: 0, skull: 0, down: 0 };

const pool = makePool({ pickOf: (n) => (n % 2 === 0 ? 2 : 1) });

describe('game log', () => {
  it('starts empty, with the start time from startGame', () => {
    expect(lobby(3).log).toEqual({ startedAt: null, rounds: [], departed: [] });
    const state = ok(lobby(3), { type: 'startGame', pool, seed: 1, startedAt: 1_234 }, 'p0').state;
    expect(state.log).toEqual({ startedAt: 1_234, rounds: [], departed: [] });
  });

  it('records a won round at the pick, with every play in order of its cards', () => {
    const state = winRound(started(3, { pool }), 'p2');
    const round = currentRound(state);
    expect(state.phase).toBe('roundResult');
    expect(state.log.rounds).toEqual([
      {
        number: 1,
        mode: 'judge',
        judgeId: 'p0',
        promptId: round.promptId,
        plays: round.submissions.map((s) => ({
          playerId: s.playerId,
          cardIds: s.cardIds,
          reactions: noReactions,
          votes: null,
        })),
        winnerIds: ['p2'],
        swaps: [],
      },
    ]);
    const next = ok(state, { type: 'nextRound' }, 'p0').state;
    expect(next.log.rounds).toHaveLength(1);
  });

  it('records a skipped round without a winner, keeping the plays made so far', () => {
    const submitted = submitFor(started(3, { pool }), 'p1');
    const round = currentRound(submitted);
    const state = ok(submitted, { type: 'skipRound' }, 'p0').state;
    expect(state.log.rounds).toEqual([
      {
        number: 1,
        mode: 'judge',
        judgeId: 'p0',
        promptId: round.promptId,
        plays: [
          {
            playerId: 'p1',
            cardIds: round.submissions[0]?.cardIds,
            reactions: noReactions,
            votes: null,
          },
        ],
        winnerIds: [],
        swaps: [],
      },
    ]);
    expect(currentRound(state).number).toBe(2);
  });

  it('records the round skipped when the judge leaves, and the judge as departed', () => {
    const judging = submitAll(started(4, { pool }));
    const state = ok(judging, { type: 'leave' }, 'p0').state;
    expect(state.log.rounds.map((r) => [r.number, r.judgeId, r.winnerIds, r.plays.length])).toEqual(
      [[1, 'p0', [], 3]],
    );
    expect(state.log.departed).toEqual([{ id: 'p0', nickname: 'Иван', score: 0 }]);
  });

  it('keeps a departed player with the score they had', () => {
    const won = winRound(started(4, { pool }), 'p3');
    const state = ok(won, { type: 'kick', playerId: 'p3' }, 'p0').state;
    expect(state.log.departed).toEqual([{ id: 'p3', nickname: 'Играч p3', score: 1 }]);
  });

  it('does not count leaving the lobby as departing a game', () => {
    const state = ok(lobby(4), { type: 'leave' }, 'p3').state;
    expect(state.log.departed).toEqual([]);
  });

  it('records the unfinished round when the game ends for lack of players', () => {
    const submitted = submitFor(started(3, { pool }), 'p1');
    const state = ok(submitted, { type: 'leave' }, 'p2').state;
    expect(state.phase).toBe('gameOver');
    expect(state.log.rounds).toEqual([expect.objectContaining({ number: 1, winnerIds: [] })]);
    expect(state.log.departed.map((p) => p.id)).toEqual(['p2']);
  });

  it('keeps the final won round when the score limit ends the game', () => {
    const state = winRound(started(3, { pool, settings: { scoreLimit: 1 } }), 'p1');
    expect(state.phase).toBe('gameOver');
    expect(state.log.rounds).toEqual([expect.objectContaining({ number: 1, winnerIds: ['p1'] })]);
  });

  it('is cleared by playAgain, and the next game gets its own start time', () => {
    const over = winRound(started(3, { pool, settings: { scoreLimit: 1 } }));
    const lobbyAgain = ok(over, { type: 'playAgain' }, 'p0').state;
    expect(lobbyAgain.log).toEqual({ startedAt: null, rounds: [], departed: [] });
    const next = ok(lobbyAgain, { type: 'startGame', pool, seed: 2, startedAt: 9_000 }, 'p0').state;
    expect(next.log).toEqual({ startedAt: 9_000, rounds: [], departed: [] });
  });
});
