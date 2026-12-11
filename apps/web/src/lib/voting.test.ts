import {
  DEFAULT_SETTINGS,
  type PlayerSummary,
  type PlayerView,
  type RoundView,
} from '@balgarshtina/protocol';
import { describe, expect, it } from 'vitest';
import {
  VOTE_FLIP_STAGGER,
  voteFlipDelay,
  voterNames,
  votesLabel,
  votingState,
  winnersTitle,
} from './voting';

const player = (id: string, nickname: string, hasVoted = false): PlayerSummary => ({
  id,
  nickname,
  score: 0,
  online: true,
  isHost: id === 'me',
  isJudge: false,
  inRound: true,
  hasSubmitted: true,
  hasVoted,
  swappedThisRound: false,
  handCount: 6,
});

const round: RoundView = {
  number: 1,
  judgeId: null,
  prompt: { id: 'q1', text: 'Лятото: ___.', pick: 1, draw: 0 },
  submittedCount: 3,
  submissions: [],
  mySubmission: null,
  winners: [],
  voterIds: ['me', 'a', 'b'],
  myVote: null,
};

const view: PlayerView = {
  playerId: 'me',
  phase: 'voting',
  settings: { ...DEFAULT_SETTINGS, mode: 'vote' },
  players: [
    player('me', 'Иван'),
    player('a', 'Мария', true),
    player('b', 'Петър'),
    player('c', 'Ния'),
  ],
  hand: [],
  round,
  gameOver: null,
};

describe('votingState', () => {
  it('counts the voters who have voted', () => {
    expect(votingState(view, round)).toEqual({
      isVoter: true,
      myVote: null,
      votedCount: 1,
      voterCount: 3,
    });
  });

  it('knows a player outside the vote', () => {
    expect(votingState({ ...view, playerId: 'c' }, round).isVoter).toBe(false);
  });
});

describe('voterNames', () => {
  it('lists the voters, the viewer first as "ти"', () => {
    expect(voterNames(view, ['a', 'me', 'b'])).toBe('ти, Мария и Петър');
    expect(voterNames(view, ['b'])).toBe('Петър');
    expect(voterNames(view, [])).toBe('');
  });

  it('names a voter who left as "Някой"', () => {
    expect(voterNames(view, ['a', 'gone'])).toBe('Мария и Някой');
  });
});

describe('votesLabel', () => {
  it('uses the Bulgarian count form', () => {
    expect(votesLabel(0)).toBe('0 гласа');
    expect(votesLabel(1)).toBe('1 глас');
    expect(votesLabel(3)).toBe('3 гласа');
  });
});

describe('winnersTitle', () => {
  it('names a single winner', () => {
    expect(winnersTitle(view, ['me'])).toBe('Ти печелиш рунда!');
    expect(winnersTitle(view, ['a'])).toBe('Мария печели рунда!');
  });

  it('announces a tie', () => {
    expect(winnersTitle(view, ['a', 'b'])).toBe('Равенство! Мария и Петър печелят по точка');
    expect(winnersTitle(view, ['a', 'me'])).toBe('Равенство! Ти и Мария печелите по точка');
  });
});

describe('voteFlipDelay', () => {
  it('staggers the cards one after another', () => {
    expect([0, 1, 2].map(voteFlipDelay)).toEqual([0, VOTE_FLIP_STAGGER, 2 * VOTE_FLIP_STAGGER]);
  });
});
