import type { PlayerId } from '@balgarshtina/protocol';
import { describe, expect, it } from 'vitest';
import { byTimer } from './actor';
import {
  currentRound,
  expectViewIsSafe,
  lobby,
  ok,
  rejects,
  started,
  submitAll,
  submitFor,
} from './test-support';
import type { GameState } from './types';
import { viewFor } from './view';

const voteGame = (count = 4, scoreLimit = 7) =>
  started(count, { settings: { mode: 'vote', scoreLimit } });

const voting = (count = 4, scoreLimit = 7) => submitAll(voteGame(count, scoreLimit));

function submissionOf(state: GameState, owner: PlayerId): string {
  const id = currentRound(state).submissions.find((s) => s.playerId === owner)?.id;
  if (!id) throw new Error(`No submission of ${owner}`);
  return id;
}

const vote = (state: GameState, voter: PlayerId, owner: PlayerId) =>
  ok(state, { type: 'vote', submissionId: submissionOf(state, owner) }, voter);

function castVotes(state: GameState, ballots: Record<PlayerId, PlayerId>): GameState {
  let next = state;
  for (const [voter, owner] of Object.entries(ballots)) next = vote(next, voter, owner).state;
  return next;
}

const scores = (state: GameState) => Object.fromEntries(state.players.map((p) => [p.id, p.score]));

describe('vote mode: rounds', () => {
  it('has no judge: everyone answers', () => {
    const state = voteGame(4);
    const round = currentRound(state);
    expect(round.judgeId).toBeNull();
    expect(round.expectedPlayerIds).toEqual(['p0', 'p1', 'p2', 'p3']);
    expect(viewFor(state, 'p0').players.map((p) => p.isJudge)).toEqual([
      false,
      false,
      false,
      false,
    ]);
    expect(state.lastJudgeSeat).toBeNull();
  });

  it('ignores the first-judge setting', () => {
    const state = started(3, { settings: { mode: 'vote', firstJudge: { kind: 'random' } } });
    expect(currentRound(state).judgeId).toBeNull();
  });

  it('lets the host switch the mode in the lobby only', () => {
    const switched = ok(lobby(3), { type: 'updateSettings', settings: { mode: 'vote' } }, 'p0');
    expect(switched.state.settings.mode).toBe('vote');
    expect(
      rejects(voteGame(3), { type: 'updateSettings', settings: { mode: 'judge' } }, 'p0'),
    ).toBe('WRONG_PHASE');
  });

  it('shows every submission face up at once when the last card is played', () => {
    const state = voting(4);
    const round = currentRound(state);
    expect(state.phase).toBe('voting');
    expect(round.submissions.every((s) => s.revealed && s.id !== null)).toBe(true);
    expect(round.voterIds.sort()).toEqual(['p0', 'p1', 'p2', 'p3']);
    const view = viewFor(state, 'p1');
    expect(view.round?.submissions.every((s) => s.cards && s.cards.length === 1)).toBe(true);
    expect(view.round?.voterIds.sort()).toEqual(['p0', 'p1', 'p2', 'p3']);
    for (const viewer of ['p0', 'p1', 'p2', 'p3']) expectViewIsSafe(state, viewer);
  });

  it('skips the round when fewer than two cards were played', () => {
    let state = voteGame(3);
    state = submitFor(state, 'p0');
    state = ok(state, { type: 'skipPlayer', playerId: 'p1' }, 'p0').state;
    const result = ok(state, { type: 'skipPlayer', playerId: 'p2' }, 'p0');
    expect(result.events).toContainEqual({ type: 'roundSkipped' });
    expect(result.state.phase).toBe('submitting');
    expect(currentRound(result.state).number).toBe(2);
    expect(result.state.log.rounds[0]).toMatchObject({ number: 1, mode: 'vote', winnerIds: [] });
  });

  it('has no judging actions', () => {
    const state = voting(3);
    const submissionId = submissionOf(state, 'p1');
    expect(rejects(state, { type: 'reveal', submissionId }, 'p0')).toBe('WRONG_PHASE');
    expect(rejects(state, { type: 'pick', submissionId }, 'p0')).toBe('WRONG_PHASE');
  });
});

describe('vote', () => {
  it('validates the voter and the target', () => {
    const state = voting(4);
    const own = submissionOf(state, 'p1');
    expect(rejects(state, { type: 'vote', submissionId: own }, 'p1')).toBe('CANNOT_TARGET_SELF');
    expect(rejects(state, { type: 'vote', submissionId: 'nope' }, 'p1')).toBe(
      'SUBMISSION_NOT_FOUND',
    );
    expect(rejects(state, { type: 'vote', submissionId: own }, 'ghost')).toBe('PLAYER_NOT_FOUND');
    const once = vote(state, 'p1', 'p2').state;
    expect(rejects(once, { type: 'vote', submissionId: submissionOf(once, 'p3') }, 'p1')).toBe(
      'ALREADY_VOTED',
    );
  });

  it('is only for players with a card in this round', () => {
    const joined = ok(voting(3), { type: 'playerJoined', nickname: 'Късен' }, 'late').state;
    expect(
      rejects(joined, { type: 'vote', submissionId: submissionOf(joined, 'p1') }, 'late'),
    ).toBe('NOT_A_VOTER');
  });

  it('is refused outside voting', () => {
    const state = voteGame(3);
    expect(rejects(state, { type: 'vote', submissionId: 's0' }, 'p1')).toBe('WRONG_PHASE');
    const judgeMode = submitAll(started(3));
    expect(
      rejects(judgeMode, { type: 'vote', submissionId: submissionOf(judgeMode, 'p1') }, 'p2'),
    ).toBe('WRONG_PHASE');
  });

  it('keeps votes secret while voting: only who has voted and your own choice', () => {
    const state = castVotes(voting(4), { p1: 'p2', p3: 'p2' });
    const view = viewFor(state, 'p1');
    expect(view.players.map((p) => [p.id, p.hasVoted])).toEqual([
      ['p0', false],
      ['p1', true],
      ['p2', false],
      ['p3', true],
    ]);
    expect(view.round?.myVote).toBe(submissionOf(state, 'p2'));
    expect(viewFor(state, 'p0').round?.myVote).toBeNull();
    for (const submission of view.round?.submissions ?? []) {
      expect(submission).not.toHaveProperty('votes');
      expect(submission).not.toHaveProperty('voterIds');
      expect(submission).not.toHaveProperty('playerId');
    }
    for (const viewer of ['p0', 'p1', 'p2', 'p3']) expectViewIsSafe(state, viewer);
  });

  it('gives the most-voted card the round when everyone has voted', () => {
    const before = voting(4);
    const result = vote(castVotes(before, { p0: 'p2', p1: 'p2', p2: 'p3' }), 'p3', 'p1');
    const state = result.state;
    expect(state.phase).toBe('roundResult');
    expect(scores(state)).toEqual({ p0: 0, p1: 0, p2: 1, p3: 0 });
    expect(currentRound(state).winners).toEqual([
      { playerId: 'p2', submissionId: submissionOf(state, 'p2') },
    ]);
    expect(result.events).toContainEqual(
      expect.objectContaining({ type: 'roundWon', playerId: 'p2' }),
    );
  });

  it('reveals the counts, the voters and the owners at the result', () => {
    const state = castVotes(voting(4), { p0: 'p2', p1: 'p2', p2: 'p3', p3: 'p1' });
    const view = viewFor(state, 'p0');
    const shown = (owner: PlayerId) =>
      view.round?.submissions.find((s) => s.id === submissionOf(state, owner));
    expect(shown('p2')).toMatchObject({ playerId: 'p2', votes: 2, voterIds: ['p0', 'p1'] });
    expect(shown('p3')).toMatchObject({ playerId: 'p3', votes: 1, voterIds: ['p2'] });
    expect(shown('p0')).toMatchObject({ playerId: 'p0', votes: 0, voterIds: [] });
    expect(view.round?.winners.map((w) => w.playerId)).toEqual(['p2']);
    expectViewIsSafe(state, 'p0');
  });

  it('lets ties share the win', () => {
    const result = vote(castVotes(voting(4), { p0: 'p1', p1: 'p0', p2: 'p0' }), 'p3', 'p1');
    expect(scores(result.state)).toEqual({ p0: 1, p1: 1, p2: 0, p3: 0 });
    expect(
      currentRound(result.state)
        .winners.map((w) => w.playerId)
        .sort(),
    ).toEqual(['p0', 'p1']);
    expect(result.events.filter((e) => e.type === 'roundWon')).toHaveLength(2);
  });

  it('works with three players, each choosing between the other two', () => {
    const state = castVotes(voting(3), { p0: 'p1', p1: 'p2', p2: 'p1' });
    expect(scores(state)).toEqual({ p0: 0, p1: 1, p2: 0 });
  });

  it('ends the game with everyone who reaches the score limit in the same round', () => {
    const state = castVotes(voting(4, 1), { p0: 'p1', p1: 'p0', p2: 'p0', p3: 'p1' });
    expect(state.phase).toBe('gameOver');
    expect(state.gameOver).toEqual({ reason: 'scoreLimit', winnerIds: ['p0', 'p1'] });
    expect(currentRound(state).winners).toHaveLength(2);
    expectViewIsSafe(state, 'p2');
  });

  it('records the mode, every play with its votes, and the winners in the log', () => {
    const state = castVotes(voting(4), { p0: 'p1', p1: 'p0', p2: 'p0', p3: 'p1' });
    const record = state.log.rounds[0];
    expect(record).toMatchObject({ number: 1, mode: 'vote', judgeId: null });
    expect(record?.winnerIds.sort()).toEqual(['p0', 'p1']);
    expect(Object.fromEntries(record?.plays.map((p) => [p.playerId, p.votes]) ?? [])).toEqual({
      p0: 2,
      p1: 2,
      p2: 0,
      p3: 0,
    });
  });

  it('records null votes in judge mode', () => {
    const judging = submitAll(started(3));
    const round = currentRound(judging);
    let state = judging;
    for (const s of round.submissions) {
      state = ok(state, { type: 'reveal', submissionId: s.id ?? '' }, 'p0').state;
    }
    state = ok(state, { type: 'pick', submissionId: round.submissions[0]?.id ?? '' }, 'p0').state;
    expect(state.log.rounds[0]?.plays.map((p) => p.votes)).toEqual([null, null]);
    expect(viewFor(state, 'p1').round?.submissions[0]).not.toHaveProperty('votes');
  });
});

describe('vote mode: control', () => {
  it('lets the host skip a voter, dropping the vote but keeping the card', () => {
    let state = castVotes(voting(4), { p0: 'p1', p1: 'p0', p2: 'p0' });
    state = ok(state, { type: 'skipPlayer', playerId: 'p3' }, 'p0').state;
    expect(state.phase).toBe('roundResult');
    expect(scores(state)).toEqual({ p0: 1, p1: 0, p2: 0, p3: 0 });
    expect(
      currentRound(state)
        .submissions.map((s) => s.playerId)
        .sort(),
    ).toEqual(['p0', 'p1', 'p2', 'p3']);
  });

  it('refuses skipping a voter who voted or someone who is not a voter', () => {
    const state = vote(voting(4), 'p1', 'p2').state;
    expect(rejects(state, { type: 'skipPlayer', playerId: 'p1' }, 'p0')).toBe('ALREADY_VOTED');
    const joined = ok(state, { type: 'playerJoined', nickname: 'Късен' }, 'late').state;
    expect(rejects(joined, { type: 'skipPlayer', playerId: 'late' }, 'p0')).toBe('NOT_A_VOTER');
    expect(rejects(state, { type: 'skipPlayer', playerId: 'p2' }, 'p1')).toBe('NOT_HOST');
  });

  it('skips the round with no winner when nobody voted', () => {
    let state = voting(3);
    state = ok(state, { type: 'skipPlayer', playerId: 'p0' }, 'p0').state;
    state = ok(state, { type: 'skipPlayer', playerId: 'p1' }, byTimer).state;
    const result = ok(state, { type: 'skipPlayer', playerId: 'p2' }, 'p0');
    expect(result.events).toContainEqual({ type: 'roundSkipped' });
    expect(result.state.phase).toBe('submitting');
    expect(scores(result.state)).toEqual({ p0: 0, p1: 0, p2: 0 });
    expect(result.state.log.rounds[0]).toMatchObject({ mode: 'vote', winnerIds: [] });
  });

  it('lets the host skip the whole round while voting', () => {
    const result = ok(voting(3), { type: 'skipRound' }, 'p0');
    expect(result.events).toContainEqual({ type: 'roundSkipped' });
    expect(currentRound(result.state)).toMatchObject({ number: 2, judgeId: null });
  });

  it('lets only the host (or a timer) start the next round', () => {
    const result = castVotes(voting(3), { p0: 'p1', p1: 'p2', p2: 'p1' });
    expect(rejects(result, { type: 'nextRound' }, 'p1')).toBe('NOT_HOST');
    const next = ok(result, { type: 'nextRound' }, 'p0').state;
    expect(currentRound(next)).toMatchObject({ number: 2, judgeId: null, votes: {}, voterIds: [] });
  });

  it('opens reactions while voting', () => {
    const state = voting(3);
    const reacted = ok(
      state,
      { type: 'react', submissionId: submissionOf(state, 'p1'), reaction: 'laugh' },
      'p2',
    ).state;
    const shown = viewFor(reacted, 'p0').round?.submissions.find(
      (s) => s.id === submissionOf(state, 'p1'),
    );
    expect(shown?.reactions.counts.laugh).toBe(1);
  });
});

describe('vote mode: leaving', () => {
  it('discards the card and vote of a player who leaves, and cancels votes for that card', () => {
    let state = castVotes(voting(5), { p1: 'p4', p2: 'p0' });
    state = ok(state, { type: 'leave' }, 'p4').state;
    const round = currentRound(state);
    expect(state.phase).toBe('voting');
    expect(round.submissions.map((s) => s.playerId)).not.toContain('p4');
    expect(round.voterIds).not.toContain('p4');
    expect(round.votes).toEqual({ p2: submissionOf(state, 'p0') });
    expect(viewFor(state, 'p1').players.find((p) => p.id === 'p1')?.hasVoted).toBe(false);
    state = vote(state, 'p1', 'p0').state;
    expect(state.phase).toBe('voting');
  });

  it('decides the round when the last missing voter leaves', () => {
    let state = castVotes(voting(5), { p0: 'p1', p1: 'p2', p2: 'p1', p3: 'p1' });
    state = ok(state, { type: 'kick', playerId: 'p4' }, 'p0').state;
    expect(state.phase).toBe('roundResult');
    expect(scores(state)).toMatchObject({ p1: 1 });
  });

  it('skips the round when only one card is left', () => {
    let state = voteGame(5);
    for (const id of ['p0', 'p1']) state = submitFor(state, id);
    for (const id of ['p2', 'p3', 'p4']) {
      state = ok(state, { type: 'skipPlayer', playerId: id }, 'p0').state;
    }
    expect(state.phase).toBe('voting');
    const result = ok(state, { type: 'leave' }, 'p1');
    expect(result.events).toContainEqual({ type: 'roundSkipped' });
    expect(currentRound(result.state).number).toBe(2);
  });

  it('keeps the finished round when someone leaves during the result', () => {
    let state = castVotes(voting(4), { p0: 'p1', p1: 'p0', p2: 'p1', p3: 'p1' });
    state = ok(state, { type: 'leave' }, 'p0').state;
    expect(state.phase).toBe('roundResult');
    const shown = viewFor(state, 'p1').round?.submissions.find(
      (s) => s.id === submissionOf(state, 'p1'),
    );
    expect(shown).toMatchObject({ votes: 3, voterIds: ['p0', 'p2', 'p3'] });
  });
});
