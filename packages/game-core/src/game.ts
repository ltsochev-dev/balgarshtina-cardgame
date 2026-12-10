import type { PlayerId, Settings } from '@balgarshtina/protocol';
import type { GameState } from './types';

export interface CreateGameOptions {
  hostId: PlayerId;
  nickname: string;
  settings: Settings;
}

export function createGame({ hostId, nickname, settings }: CreateGameOptions): GameState {
  return {
    phase: 'lobby',
    settings: { ...settings, packIds: [...settings.packIds] },
    players: [
      { id: hostId, nickname: nickname.trim(), seat: 0, score: 0, online: false, hand: [] },
    ],
    hostId,
    cards: { prompts: {}, responses: {} },
    promptDeck: [],
    promptDiscard: [],
    responseDeck: [],
    responseDiscard: [],
    round: null,
    roundsPlayed: 0,
    lastJudgeSeat: null,
    seenPromptIds: [],
    rng: 0,
    nextSeat: 1,
    nextSubmissionSeq: 0,
    gameOver: null,
  };
}

export function resetToLobby(game: GameState): void {
  game.phase = 'lobby';
  game.cards = { prompts: {}, responses: {} };
  game.promptDeck = [];
  game.promptDiscard = [];
  game.responseDeck = [];
  game.responseDiscard = [];
  game.round = null;
  game.roundsPlayed = 0;
  game.lastJudgeSeat = null;
  game.gameOver = null;
  for (const player of game.players) {
    player.score = 0;
    player.hand = [];
  }
}
