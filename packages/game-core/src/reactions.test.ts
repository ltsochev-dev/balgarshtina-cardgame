import type { ReactionKind } from '@balgarshtina/protocol';
import { describe, expect, it } from 'vitest';
import {
  currentRound,
  expectViewIsSafe,
  ok,
  rejects,
  revealAll,
  started,
  submitAll,
  winRound,
} from './test-support';
import type { GameState } from './types';
import { viewFor } from './view';

function submissionOf(state: GameState, playerId: string): string {
  const id = currentRound(state).submissions.find((s) => s.playerId === playerId)?.id;
  if (!id) throw new Error(`No submission of ${playerId}`);
  return id;
}

const react = (state: GameState, by: string, owner: string, reaction: ReactionKind) =>
  ok(state, { type: 'react', submissionId: submissionOf(state, owner), reaction }, by).state;

const reactionsOn = (state: GameState, viewer: string, owner: string) =>
  viewFor(state, viewer).round?.submissions.find((s) => s.id === submissionOf(state, owner))
    ?.reactions;

describe('react', () => {
  const judging = () => revealAll(submitAll(started(4)));

  it('counts reactions per submission and shows the viewer their own', () => {
    let state = react(judging(), 'p2', 'p1', 'laugh');
    state = react(state, 'p3', 'p1', 'laugh');
    state = react(state, 'p2', 'p1', 'fire');
    expect(reactionsOn(state, 'p2', 'p1')).toEqual({
      counts: { laugh: 2, fire: 1, skull: 0, down: 0 },
      mine: ['laugh', 'fire'],
    });
    expect(reactionsOn(state, 'p0', 'p1')?.mine).toEqual([]);
    for (const viewer of ['p0', 'p1', 'p2', 'p3']) expectViewIsSafe(state, viewer);
    expect(JSON.stringify(viewFor(state, 'p0'))).not.toContain('"p2","p3"');
  });

  it('is a toggle', () => {
    const once = react(judging(), 'p2', 'p1', 'skull');
    const twice = react(once, 'p2', 'p1', 'skull');
    expect(reactionsOn(twice, 'p2', 'p1')).toEqual({
      counts: { laugh: 0, fire: 0, skull: 0, down: 0 },
      mine: [],
    });
  });

  it('lets the judge react', () => {
    const state = react(judging(), 'p0', 'p1', 'down');
    expect(reactionsOn(state, 'p1', 'p1')?.counts.down).toBe(1);
  });

  it('refuses reacting to your own submission', () => {
    const state = judging();
    expect(
      rejects(
        state,
        { type: 'react', submissionId: submissionOf(state, 'p1'), reaction: 'fire' },
        'p1',
      ),
    ).toBe('CANNOT_TARGET_SELF');
  });

  it('refuses face-down and unknown submissions', () => {
    const state = submitAll(started(4));
    const hidden = submissionOf(state, 'p1');
    expect(rejects(state, { type: 'react', submissionId: hidden, reaction: 'fire' }, 'p2')).toBe(
      'NOT_ALLOWED',
    );
    expect(rejects(state, { type: 'react', submissionId: 'nope', reaction: 'fire' }, 'p2')).toBe(
      'SUBMISSION_NOT_FOUND',
    );
  });

  it('is open in roundResult and closes at the next round', () => {
    const result = winRound(started(4), 'p1');
    const state = react(result, 'p2', 'p1', 'fire');
    expect(state.log.rounds[0]?.plays.find((p) => p.playerId === 'p1')?.reactions.fire).toBe(1);
    const next = ok(state, { type: 'nextRound' }, 'p0').state;
    expect(currentRound(next).reactions).toEqual({});
    expect(rejects(next, { type: 'react', submissionId: 's0', reaction: 'fire' }, 'p2')).toBe(
      'WRONG_PHASE',
    );
  });

  it('records the counts in the log when the winner is picked', () => {
    let state = react(judging(), 'p2', 'p1', 'laugh');
    state = react(state, 'p3', 'p1', 'laugh');
    const round = currentRound(state);
    const winning = round.submissions[0]?.id ?? '';
    state = ok(state, { type: 'pick', submissionId: winning }, 'p0').state;
    expect(state.log.rounds[0]?.plays.find((p) => p.playerId === 'p1')?.reactions).toEqual({
      laugh: 2,
      fire: 0,
      skull: 0,
      down: 0,
    });
  });
});
