import { describe, expect, it } from 'vitest';
import {
  currentRound,
  expectPublicViewIsSafe,
  expectViewIsSafe,
  handOf,
  lobby,
  makePool,
  ok,
  revealAll,
  started,
  submitAll,
  submitFor,
  winRound,
} from './test-support';
import type { GameState } from './types';
import { publicView, viewFor } from './view';

const noReactions = { counts: { laugh: 0, fire: 0, skull: 0, down: 0 }, mine: [] };

const pool = makePool({ pickOf: (n) => (n % 3 === 0 ? 2 : 1) });

function everyPhase(): Record<string, GameState> {
  const submitting = submitFor(started(4, { pool, seed: 3 }), 'p1');
  const judging = submitAll(submitting);
  const firstId = currentRound(judging).submissions[0]?.id ?? '';
  const partlyRevealed = ok(judging, { type: 'reveal', submissionId: firstId }, 'p0').state;
  const roundResult = winRound(submitting);
  const gameOver = winRound(started(4, { pool, settings: { scoreLimit: 1 } }));
  const abandoned = ok(submitFor(started(3, { pool }), 'p1'), { type: 'leave' }, 'p2').state;
  return {
    lobby: lobby(4),
    submitting,
    judging,
    partlyRevealed,
    allRevealed: revealAll(judging),
    roundResult,
    gameOver,
    abandoned,
  };
}

describe('viewFor', () => {
  it('shows a player their own submission and nobody else', () => {
    const state = submitFor(started(4, { pool, seed: 3 }), 'p1');
    const played = currentRound(state).submissions.find((s) => s.playerId === 'p1')?.cardIds;
    expect(viewFor(state, 'p1').round?.mySubmission?.map((card) => card.id)).toEqual(played);
    expect(viewFor(state, 'p2').round?.mySubmission).toBeNull();
    expect(viewFor(state, 'p0').round?.mySubmission).toBeNull();
  });

  for (const [name, state] of Object.entries(everyPhase())) {
    it(`leaks nothing in ${name}, for every player and an outsider`, () => {
      for (const player of state.players) expectViewIsSafe(state, player.id);
      expectViewIsSafe(state, 'outsider');
    });

    it(`leaks nothing to a watcher in ${name}`, () => {
      expectPublicViewIsSafe(state);
    });
  }

  it('shows your own hand and only counts for others', () => {
    const state = started(3, { pool });
    const view = viewFor(state, 'p1');
    expect(view.hand.map((card) => card.id)).toEqual(handOf(state, 'p1'));
    expect(view.players.map((p) => p.handCount)).toEqual(state.players.map((p) => p.hand.length));
    expect(view.players.find((p) => p.id === 'p0')).toMatchObject({ isHost: true, isJudge: true });
  });

  it('marks who answers this round', () => {
    const view = viewFor(started(3, { pool }), 'p1');
    expect(view.players.map((p) => p.inRound)).toEqual([false, true, true]);
  });

  it('shows only a count of submissions while submitting', () => {
    const view = viewFor(submitFor(started(4, { pool }), 'p1'), 'p2');
    expect(view.round?.submittedCount).toBe(1);
    expect(view.round?.submissions).toEqual([]);
    expect(view.players.find((p) => p.id === 'p1')?.hasSubmitted).toBe(true);
  });

  it('shows face-down submissions without text, then text once revealed', () => {
    const judging = submitAll(started(3, { pool }));
    const [first, second] = currentRound(judging).submissions;
    expect(viewFor(judging, 'p1').round?.submissions).toEqual([
      { id: first?.id, revealed: false, reactions: noReactions },
      { id: second?.id, revealed: false, reactions: noReactions },
    ]);
    const revealed = ok(judging, { type: 'reveal', submissionId: first?.id ?? '' }, 'p0').state;
    const shown = viewFor(revealed, 'p2').round?.submissions[0];
    expect(shown?.cards?.map((card) => card.id)).toEqual(first?.cardIds);
    expect(shown).not.toHaveProperty('playerId');
  });

  it('reveals every owner once the winner is picked', () => {
    const result = winRound(started(3, { pool }), 'p2');
    const view = viewFor(result, 'p1');
    expect(view.round?.winners.map((w) => w.playerId)).toEqual(['p2']);
    expect(view.round?.submissions.map((s) => s.playerId).sort()).toEqual(['p1', 'p2']);
  });

  it('reports the game over reason and winners', () => {
    const view = viewFor(winRound(started(3, { pool, settings: { scoreLimit: 1 } }), 'p1'), 'p2');
    expect(view.phase).toBe('gameOver');
    expect(view.gameOver).toMatchObject({ reason: 'scoreLimit', winnerIds: ['p1'] });
  });

  it('returns copies that cannot change the state', () => {
    const state = started(3, { pool });
    const before = JSON.stringify(state);
    const view = viewFor(state, 'p1');
    view.settings.packIds.push('x');
    const card = view.hand[0];
    if (card) card.text = 'changed';
    expect(JSON.stringify(state)).toBe(before);
  });
});

describe('publicView', () => {
  it('is what an outsider sees, without a hand, own submission or vote', () => {
    for (const state of Object.values(everyPhase())) {
      const { playerId: _id, hand, round, ...table } = viewFor(state, 'outsider');
      expect(hand).toEqual([]);
      const { mySubmission: _mine, myVote: _vote, ...publicRound } = round ?? {};
      expect(publicView(state)).toEqual({ ...table, round: round ? publicRound : null });
    }
  });

  it('shows reaction counts but no reactions as the watcher’s own', () => {
    const judging = revealAll(submitAll(started(3, { pool })));
    const target = currentRound(judging).submissions.find((s) => s.playerId === 'p1');
    const reacted = ok(
      judging,
      { type: 'react', submissionId: target?.id ?? '', reaction: 'laugh' },
      'p2',
    ).state;
    const shown = publicView(reacted).round?.submissions.find((s) => s.id === target?.id);
    expect(shown?.reactions).toEqual({ counts: { ...noReactions.counts, laugh: 1 }, mine: [] });
  });

  it('shows the votes only once the round is decided, like a player sees them', () => {
    const voting = submitAll(started(4, { pool, settings: { mode: 'vote' } }));
    expect(publicView(voting).phase).toBe('voting');
    expect(publicView(voting).round?.submissions.every((s) => s.votes === undefined)).toBe(true);
  });
});
