import { DEFAULT_SETTINGS, type PublicView } from '@balgarshtina/protocol';
import { describe, expect, it } from 'vitest';
import { me, waitingLabel } from './players';
import { watcherView } from './watch';

const player = {
  id: 'p1',
  nickname: 'Мария',
  score: 0,
  online: true,
  isHost: true,
  isJudge: false,
  inRound: true,
  hasSubmitted: false,
  hasVoted: false,
  swappedThisRound: false,
  handCount: 6,
};

const submitting: PublicView = {
  phase: 'submitting',
  settings: DEFAULT_SETTINGS,
  players: [player],
  round: {
    number: 1,
    judgeId: null,
    prompt: { id: 'q1', text: 'Най-хубавото на лятото: ___.', pick: 1, draw: 0 },
    submittedCount: 0,
    submissions: [],
    winners: [],
    voterIds: [],
  },
  gameOver: null,
};

describe('watcherView', () => {
  it('is the public view with nobody as "me", no hand, no own submission or vote', () => {
    const view = watcherView(submitting);
    expect(me(view)).toBeUndefined();
    expect(view.hand).toEqual([]);
    expect(view.round).toMatchObject({ mySubmission: null, myVote: null });
    expect(view.players).toEqual(submitting.players);
  });

  it('names every player we wait for, never "теб"', () => {
    expect(waitingLabel(watcherView(submitting))).toBe('Чакаме: Мария');
  });
});
