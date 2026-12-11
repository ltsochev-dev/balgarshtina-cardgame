import type { Settings } from './game';

export const MIN_PLAYERS = 3;

export const HAND_SWAP_COST = 1;

export const DEFAULT_SETTINGS: Settings = {
  locale: 'bg',
  packIds: [],
  nsfw: false,
  handSize: 6,
  scoreLimit: 7,
  maxPlayers: 10,
  pickTwoDrawsOne: true,
  firstJudge: { kind: 'host' },
  mode: 'judge',
};
