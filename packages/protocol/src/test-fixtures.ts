import { DEFAULT_SETTINGS } from './constants';
import type { PlayerView } from './game';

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
      { id: 's1', revealed: false },
      { id: 's2', revealed: true, cards: [{ id: 'r9', text: 'Ракия' }] },
    ],
    mySubmission: null,
    winner: null,
  },
  gameOver: null,
};
