import type { PlayerId } from '@balgarshtina/protocol';
import { pickSeeded } from './decks';
import type { GameState, PlayerState } from './types';

export function findPlayer(game: GameState, playerId: PlayerId): PlayerState | undefined {
  return game.players.find((player) => player.id === playerId);
}

export function nextJudge(game: GameState): PlayerState | undefined {
  const last = game.lastJudgeSeat;
  if (last === null) return game.players[0];
  return game.players.find((player) => player.seat > last) ?? game.players[0];
}

export function firstJudge(game: GameState): PlayerState | undefined {
  const choice = game.settings.firstJudge;
  if (choice.kind === 'random') return pickSeeded(game, game.players);
  const chosenId = choice.kind === 'player' ? choice.playerId : game.hostId;
  return (chosenId !== null && findPlayer(game, chosenId)) || game.players[0];
}

export function nextHost(game: GameState): PlayerId | null {
  const host = game.players.find((player) => player.online) ?? game.players[0];
  return host?.id ?? null;
}

export function leaderIds(game: GameState): PlayerId[] {
  const best = Math.max(...game.players.map((player) => player.score));
  return game.players.filter((player) => player.score === best).map((player) => player.id);
}

export function normalizeNickname(nickname: string): string {
  return nickname.normalize('NFC').trim().toLowerCase();
}
