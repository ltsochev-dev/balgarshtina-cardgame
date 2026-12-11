import { DEFAULT_SETTINGS, type PlayerSummary, type PlayerView } from '@balgarshtina/protocol';
import { describe, expect, it } from 'vitest';
import { handSwapState, isSwappedHand } from './hand-swap';

function submitting(self: Partial<PlayerSummary> = {}, extra: Partial<PlayerView> = {}) {
  const view: PlayerView = {
    playerId: 'p1',
    phase: 'submitting',
    settings: DEFAULT_SETTINGS,
    players: [
      {
        id: 'p1',
        nickname: 'Иван',
        score: 1,
        online: true,
        isHost: true,
        isJudge: false,
        inRound: true,
        hasSubmitted: false,
        hasVoted: false,
        swappedThisRound: false,
        handCount: 1,
        ...self,
      },
    ],
    hand: [{ id: 'r1', text: 'Ракия' }],
    round: {
      number: 1,
      judgeId: 'p2',
      prompt: { id: 'q1', text: 'Лятото: ___.', pick: 1, draw: 0 },
      submittedCount: 0,
      submissions: [],
      mySubmission: null,
      winners: [],
      voterIds: [],
      myVote: null,
    },
    gameOver: null,
  };
  return { ...view, ...extra };
}

describe('handSwapState', () => {
  it('can be used with a point, before submitting', () => {
    expect(handSwapState(submitting())).toEqual({ visible: true, blockedBy: null });
  });

  it('says why it cannot be used', () => {
    expect(handSwapState(submitting({ score: 0 })).blockedBy).toBe('нямаш точки');
    expect(handSwapState(submitting({ swappedThisRound: true })).blockedBy).toBe('вече смени');
    expect(handSwapState(submitting({}, { hand: [] })).blockedBy).toBe('нямаш карти');
  });

  it('is hidden outside submitting and after submitting', () => {
    expect(handSwapState({ ...submitting(), phase: 'judging' }).visible).toBe(false);
    const view = submitting();
    const round = view.round && { ...view.round, mySubmission: [{ id: 'r1', text: 'x' }] };
    expect(handSwapState({ ...view, round }).visible).toBe(false);
  });
});

describe('isSwappedHand', () => {
  it('is true only when no card is kept', () => {
    expect(isSwappedHand(['a', 'b'], ['c', 'd'])).toBe(true);
    expect(isSwappedHand(['a', 'b'], ['b', 'c'])).toBe(false);
    expect(isSwappedHand(['a', 'b'], ['a'])).toBe(false);
    expect(isSwappedHand([], ['a'])).toBe(false);
    expect(isSwappedHand(['a'], [])).toBe(false);
  });
});
