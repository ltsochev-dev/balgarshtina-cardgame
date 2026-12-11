import { DEFAULT_SETTINGS } from './constants';
import type { PlayerView, PublicView, SubmissionReactions } from './game';

const noReactions: SubmissionReactions = {
  counts: { laugh: 0, fire: 0, skull: 0, down: 0 },
  mine: [],
};

export const samplePlayerView: PlayerView = {
  playerId: 'p1',
  phase: 'judging',
  settings: DEFAULT_SETTINGS,
  players: [
    {
      id: 'p1',
      nickname: 'Иван',
      score: 2,
      online: true,
      isHost: true,
      isJudge: false,
      inRound: true,
      hasSubmitted: true,
      hasVoted: false,
      swappedThisRound: false,
      handCount: 6,
    },
  ],
  hand: [{ id: 'r1', text: 'Баба ми на дискотека' }],
  round: {
    number: 3,
    judgeId: 'p2',
    prompt: { id: 'q1', text: 'Най-хубавото на лятото: ___.', pick: 1, draw: 0 },
    submittedCount: 2,
    submissions: [
      { id: 's1', revealed: false, reactions: noReactions },
      {
        id: 's2',
        revealed: true,
        cards: [{ id: 'r9', text: 'Ракия' }],
        reactions: { counts: { laugh: 2, fire: 0, skull: 1, down: 0 }, mine: ['laugh'] },
      },
    ],
    mySubmission: null,
    winners: [],
    voterIds: [],
    myVote: null,
  },
  gameOver: null,
};

function publicOf({ playerId: _playerId, hand: _hand, round, ...table }: PlayerView): PublicView {
  if (!round) return { ...table, round: null };
  const { mySubmission: _mySubmission, myVote: _myVote, ...publicRound } = round;
  return { ...table, round: publicRound };
}

export const samplePublicView: PublicView = publicOf(samplePlayerView);
