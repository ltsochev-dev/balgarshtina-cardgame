import { describe, expect, it } from 'vitest';
import { byAdmin, byTimer } from './actor';
import {
  currentRound,
  expectCardsConserved,
  handOf,
  lobby,
  makePool,
  ok,
  rejects,
  revealAll,
  started,
  submitAll,
  submitFor,
  winRound,
} from './test-support';

const pool = makePool();

describe('skipPlayer', () => {
  it('removes a waiting player from the round; their hand is kept', () => {
    const state = submitFor(started(4, { pool }), 'p1');
    const hand = handOf(state, 'p3');
    const { state: next, events } = ok(state, { type: 'skipPlayer', playerId: 'p3' }, 'p0');
    expect(currentRound(next).expectedPlayerIds).toEqual(['p1', 'p2']);
    expect(handOf(next, 'p3')).toEqual(hand);
    expect(next.phase).toBe('submitting');
    expect(events).toEqual([]);
  });

  it('starts judging when the skipped player was the last one missing', () => {
    let state = started(4, { pool });
    state = submitFor(submitFor(state, 'p1'), 'p2');
    const next = ok(state, { type: 'skipPlayer', playerId: 'p3' }, byTimer).state;
    expect(next.phase).toBe('judging');
    expect(currentRound(next).submissions).toHaveLength(2);
  });

  it('skips the round when nobody is left to submit', () => {
    let state = ok(started(3, { pool }), { type: 'skipPlayer', playerId: 'p1' }, 'p0').state;
    const { state: next, events } = ok(state, { type: 'skipPlayer', playerId: 'p2' }, 'p0');
    expect(events).toEqual([{ type: 'roundSkipped' }]);
    expect(currentRound(next)).toMatchObject({ number: 2, judgeId: 'p1' });
    state = next;
    expectCardsConserved(state, pool);
  });

  it('validates role, phase and target', () => {
    const state = submitFor(started(4, { pool }), 'p1');
    expect(rejects(state, { type: 'skipPlayer', playerId: 'p2' }, 'p1')).toBe('NOT_HOST');
    expect(rejects(state, { type: 'skipPlayer', playerId: 'ghost' }, 'p0')).toBe(
      'PLAYER_NOT_FOUND',
    );
    expect(rejects(state, { type: 'skipPlayer', playerId: 'p0' }, 'p0')).toBe('IS_JUDGE');
    expect(rejects(state, { type: 'skipPlayer', playerId: 'p1' }, 'p0')).toBe('ALREADY_SUBMITTED');
    expect(rejects(submitAll(state), { type: 'skipPlayer', playerId: 'p2' }, 'p0')).toBe(
      'WRONG_PHASE',
    );
    expect(rejects(lobby(3), { type: 'skipPlayer', playerId: 'p2' }, 'p0')).toBe('WRONG_PHASE');
    const skipped = ok(state, { type: 'skipPlayer', playerId: 'p2' }, 'p0').state;
    expect(rejects(skipped, { type: 'skipPlayer', playerId: 'p2' }, 'p0')).toBe('NOT_IN_ROUND');
  });
});

describe('skipRound', () => {
  it('discards the prompt and submitted cards and starts the next round', () => {
    const state = submitFor(started(4, { pool }), 'p1');
    const played = currentRound(state).submissions[0]?.cardIds ?? [];
    const promptId = currentRound(state).promptId;
    const { state: next, events } = ok(state, { type: 'skipRound' }, 'p0');
    expect(events).toEqual([{ type: 'roundSkipped' }]);
    expect(next.promptDiscard).toEqual([promptId]);
    expect(next.responseDiscard).toEqual(played);
    expect(currentRound(next)).toMatchObject({ number: 2, judgeId: 'p1' });
    expect(next.phase).toBe('submitting');
    expectCardsConserved(next, pool);
  });

  it('works during judging and from the timer', () => {
    const state = submitAll(started(3, { pool }));
    expect(ok(state, { type: 'skipRound' }, byTimer).state.phase).toBe('submitting');
  });

  it('is host only and only while a round is open', () => {
    expect(rejects(started(3), { type: 'skipRound' }, 'p1')).toBe('NOT_HOST');
    expect(rejects(winRound(started(3)), { type: 'skipRound' }, 'p0')).toBe('WRONG_PHASE');
    expect(rejects(lobby(3), { type: 'skipRound' }, 'p0')).toBe('WRONG_PHASE');
  });

  it('ends the game when the prompt deck is empty', () => {
    const state = started(3, { pool: makePool({ prompts: 1 }) });
    const { state: next, events } = ok(state, { type: 'skipRound' }, 'p0');
    expect(next.phase).toBe('gameOver');
    expect(events.map((e) => e.type)).toEqual(['roundSkipped', 'gameOver']);
    expect(next.gameOver).toEqual({ reason: 'promptsExhausted', winnerIds: ['p0', 'p1', 'p2'] });
  });
});

describe('kick and leave', () => {
  it('kick is host only, cannot target self, needs an existing player', () => {
    const state = lobby(3);
    expect(rejects(state, { type: 'kick', playerId: 'p2' }, 'p1')).toBe('NOT_HOST');
    expect(rejects(state, { type: 'kick', playerId: 'p0' }, 'p0')).toBe('CANNOT_TARGET_SELF');
    expect(rejects(state, { type: 'kick', playerId: 'ghost' }, 'p0')).toBe('PLAYER_NOT_FOUND');
    expect(rejects(state, { type: 'leave' }, 'ghost')).toBe('PLAYER_NOT_FOUND');
  });

  it('lets the admin kick anyone, the host included, and nothing else', () => {
    const { state, events } = ok(lobby(3), { type: 'kick', playerId: 'p0' }, byAdmin);
    expect(state.players.map((p) => p.id)).toEqual(['p1', 'p2']);
    expect(events).toEqual([
      { type: 'playerKicked', playerId: 'p0' },
      { type: 'hostChanged', playerId: 'p1' },
    ]);
    expect(rejects(lobby(3), { type: 'kick', playerId: 'ghost' }, byAdmin)).toBe(
      'PLAYER_NOT_FOUND',
    );
    expect(rejects(started(3), { type: 'skipRound' }, byAdmin)).toBe('NOT_ALLOWED');
    expect(rejects(lobby(3), { type: 'leave' }, byAdmin)).toBe('NOT_ALLOWED');
  });

  it('removes the player in the lobby', () => {
    const { state, events } = ok(lobby(3), { type: 'kick', playerId: 'p1' }, 'p0');
    expect(state.players.map((p) => p.id)).toEqual(['p0', 'p2']);
    expect(events).toEqual([{ type: 'playerKicked', playerId: 'p1' }]);
  });

  it('passes the host role to the first online player when the host leaves', () => {
    const offline = ok(lobby(4), { type: 'playerDisconnected' }, 'p1').state;
    const { state, events } = ok(offline, { type: 'leave' }, 'p0');
    expect(state.hostId).toBe('p2');
    expect(events).toEqual([
      { type: 'playerLeft', playerId: 'p0' },
      { type: 'hostChanged', playerId: 'p2' },
    ]);
  });

  it('falls back to an offline player when nobody is online', () => {
    let state = lobby(2);
    state = ok(state, { type: 'playerDisconnected' }, 'p1').state;
    expect(ok(state, { type: 'leave' }, 'p0').state.hostId).toBe('p1');
  });

  it('discards the hand and the submission of a player who leaves mid-round', () => {
    const state = submitFor(started(4, { pool }), 'p1');
    const { state: next } = ok(state, { type: 'leave' }, 'p1');
    expect(currentRound(next).submissions).toEqual([]);
    expect(currentRound(next).expectedPlayerIds).toEqual(['p2', 'p3']);
    expectCardsConserved(next, pool);
  });

  it('starts judging if the leaver was the last one missing', () => {
    let state = started(4, { pool });
    state = submitFor(submitFor(state, 'p1'), 'p2');
    const next = ok(state, { type: 'kick', playerId: 'p3' }, 'p0').state;
    expect(next.phase).toBe('judging');
  });

  it('removes the submission of a leaver during judging', () => {
    const state = revealAll(submitAll(started(4, { pool })));
    const next = ok(state, { type: 'leave' }, 'p2').state;
    expect(next.phase).toBe('judging');
    expect(
      currentRound(next)
        .submissions.map((s) => s.playerId)
        .sort(),
    ).toEqual(['p1', 'p3']);
    expectCardsConserved(next, pool);
  });

  it('skips the round when the judge leaves', () => {
    const state = submitFor(started(4, { pool }), 'p1');
    const left = ok(state, { type: 'leave' }, 'p0');
    expect(left.events.map((e) => e.type)).toEqual(['playerLeft', 'hostChanged', 'roundSkipped']);
    expect(currentRound(left.state)).toMatchObject({ number: 2, judgeId: 'p1' });
    expectCardsConserved(left.state, pool);
  });

  it('skips the round when the host kicks the judge', () => {
    const second = ok(winRound(started(4, { pool })), { type: 'nextRound' }, 'p0').state;
    expect(currentRound(second).judgeId).toBe('p1');
    const { state, events } = ok(second, { type: 'kick', playerId: 'p1' }, 'p0');
    expect(events.map((e) => e.type)).toEqual(['playerKicked', 'roundSkipped']);
    expect(currentRound(state)).toMatchObject({ number: 3, judgeId: 'p2' });
  });

  it('keeps the finished round when someone leaves during roundResult', () => {
    const result = winRound(started(4, { pool }), 'p2');
    const next = ok(result, { type: 'leave' }, 'p2').state;
    expect(next.phase).toBe('roundResult');
    expect(currentRound(next).winners.map((w) => w.playerId)).toEqual(['p2']);
    expectCardsConserved(next, pool);
    const after = ok(next, { type: 'nextRound' }, 'p0').state;
    expect(currentRound(after).judgeId).toBe('p1');
  });

  it('lets the next judge follow the seat of a judge who left', () => {
    const result = winRound(started(4, { pool, settings: { scoreLimit: 10 } }));
    const second = ok(result, { type: 'nextRound' }, 'p0').state;
    expect(currentRound(second).judgeId).toBe('p1');
    const skipped = ok(second, { type: 'leave' }, 'p1').state;
    expect(currentRound(skipped).judgeId).toBe('p2');
  });

  it('ends the game when fewer than MIN_PLAYERS remain', () => {
    const state = submitFor(started(3, { pool }), 'p1');
    const { state: over, events } = ok(state, { type: 'leave' }, 'p2');
    expect(over.phase).toBe('gameOver');
    expect(over.round).toBeNull();
    expect(over.gameOver).toEqual({ reason: 'notEnoughPlayers', winnerIds: ['p0', 'p1'] });
    expect(events.at(-1)).toEqual({
      type: 'gameOver',
      reason: 'notEnoughPlayers',
      winnerIds: ['p0', 'p1'],
    });
    expectCardsConserved(over, pool);
  });

  it('allows leaving after the game is over', () => {
    const over = winRound(started(3, { settings: { scoreLimit: 1 } }));
    const { state } = ok(over, { type: 'leave' }, 'p1');
    expect(state.phase).toBe('gameOver');
    expect(state.players).toHaveLength(2);
  });
});
