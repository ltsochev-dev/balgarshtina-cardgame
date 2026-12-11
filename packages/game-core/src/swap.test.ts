import { describe, expect, it } from 'vitest';
import {
  currentRound,
  expectCardsConserved,
  handOf,
  makePool,
  ok,
  rejects,
  started,
  submitAll,
  submitFor,
  winRound,
} from './test-support';
import type { GameState } from './types';
import { viewFor } from './view';

function withScore(state: GameState, id: string, score: number): GameState {
  const next = structuredClone(state);
  const player = next.players.find((p) => p.id === id);
  if (!player) throw new Error(`No player ${id}`);
  player.score = score;
  return next;
}

const scoreOf = (state: GameState, id: string) => state.players.find((p) => p.id === id)?.score;

describe('swapHand', () => {
  it('replaces the whole hand with new cards for one point', () => {
    const pool = makePool();
    const state = withScore(started(4, { pool }), 'p1', 2);
    const oldHand = handOf(state, 'p1');
    const { state: next, events } = ok(state, { type: 'swapHand' }, 'p1');
    const newHand = handOf(next, 'p1');
    expect(newHand).toHaveLength(oldHand.length);
    expect(newHand.filter((id) => oldHand.includes(id))).toEqual([]);
    expect(next.responseDiscard).toEqual(expect.arrayContaining(oldHand));
    expect(scoreOf(next, 'p1')).toBe(1);
    expect(currentRound(next).swappedPlayerIds).toEqual(['p1']);
    expect(events).toEqual([{ type: 'handSwapped', playerId: 'p1' }]);
    expectCardsConserved(next, pool);
  });

  it('keeps the extra cards of a pick-two round', () => {
    const pool = makePool({ pickOf: () => 2 });
    const state = withScore(started(3, { pool }), 'p1', 1);
    expect(handOf(state, 'p1')).toHaveLength(7);
    const next = ok(state, { type: 'swapHand' }, 'p1').state;
    expect(handOf(next, 'p1')).toHaveLength(7);
    expect(scoreOf(next, 'p1')).toBe(0);
  });

  it('lets the judge swap too', () => {
    const state = withScore(started(3), 'p0', 1);
    const next = ok(state, { type: 'swapHand' }, 'p0').state;
    expect(scoreOf(next, 'p0')).toBe(0);
  });

  it('needs a point', () => {
    expect(rejects(started(3), { type: 'swapHand' }, 'p1')).toBe('NOT_ENOUGH_POINTS');
  });

  it('is allowed once per round, and again next round', () => {
    const state = withScore(started(4), 'p1', 3);
    const swapped = ok(state, { type: 'swapHand' }, 'p1').state;
    expect(rejects(swapped, { type: 'swapHand' }, 'p1')).toBe('ALREADY_SWAPPED');
    const nextRound = ok(winRound(swapped, 'p2'), { type: 'nextRound' }, 'p0').state;
    expect(currentRound(nextRound).swappedPlayerIds).toEqual([]);
    expect(rejects(nextRound, { type: 'swapHand' }, 'p1')).toBe('OK');
  });

  it('is refused after submitting and outside the submitting phase', () => {
    const state = withScore(started(4), 'p1', 2);
    expect(rejects(submitFor(state, 'p1'), { type: 'swapHand' }, 'p1')).toBe('ALREADY_SUBMITTED');
    expect(rejects(submitAll(state), { type: 'swapHand' }, 'p1')).toBe('WRONG_PHASE');
  });

  it('is refused when no card is left to draw', () => {
    const state = withScore(started(3), 'p1', 2);
    state.responseDeck = [];
    state.responseDiscard = [];
    expect(rejects(state, { type: 'swapHand' }, 'p1')).toBe('NOT_ENOUGH_CARDS');
  });

  it('comes back short when the piles run low, never with the old cards', () => {
    const state = withScore(started(3), 'p1', 1);
    state.responseDiscard.push(...state.responseDeck.splice(0, state.responseDeck.length - 2));
    const deckAndDiscard = [...state.responseDeck, ...state.responseDiscard];
    state.responseDiscard = [];
    state.responseDeck = deckAndDiscard.slice(0, 2);
    const oldHand = handOf(state, 'p1');
    const next = ok(state, { type: 'swapHand' }, 'p1').state;
    expect(handOf(next, 'p1')).toHaveLength(2);
    expect(handOf(next, 'p1').filter((id) => oldHand.includes(id))).toEqual([]);
  });

  it('shows in the view and is recorded in the log', () => {
    const state = withScore(started(4), 'p1', 1);
    const next = ok(state, { type: 'swapHand' }, 'p1').state;
    const summary = viewFor(next, 'p2').players.find((p) => p.id === 'p1');
    expect(summary?.swappedThisRound).toBe(true);
    const won = winRound(next, 'p2');
    expect(won.log.rounds[0]?.swaps).toEqual(['p1']);
  });
});
