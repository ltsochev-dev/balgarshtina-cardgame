import { copySettings, type GameState } from '@balgarshtina/game-core';
import type { RoomCode } from '@balgarshtina/protocol';
import type { FinishedGame, FinishedGamePlayer } from './ports';

/**
 * The history record of a game that has just reached gameOver. Null when the game is not over, or
 * when it has no start time: a game restored from a snapshot written before the log existed.
 */
export function finishedGame(
  roomCode: RoomCode,
  game: GameState,
  endedAt: number,
): FinishedGame | null {
  const { gameOver, log } = game;
  if (game.phase !== 'gameOver' || !gameOver || log.startedAt === null) return null;
  const winners = new Set(gameOver.winnerIds);
  const players: FinishedGamePlayer[] = [
    ...game.players.map((player) => ({
      playerId: player.id,
      nickname: player.nickname,
      score: player.score,
      isWinner: winners.has(player.id),
      leftEarly: false,
    })),
    ...log.departed.map((player) => ({
      playerId: player.id,
      nickname: player.nickname,
      score: player.score,
      isWinner: false,
      leftEarly: true,
    })),
  ];
  return {
    roomCode,
    locale: game.settings.locale,
    settings: copySettings(game.settings),
    endReason: gameOver.reason,
    startedAt: log.startedAt,
    endedAt,
    players,
    rounds: log.rounds.map((round) => ({
      number: round.number,
      mode: round.mode,
      judgeId: round.judgeId,
      promptId: round.promptId,
      winnerIds: [...round.winnerIds],
      plays: round.plays.map((play) => ({
        playerId: play.playerId,
        cardIds: [...play.cardIds],
        won: round.winnerIds.includes(play.playerId),
        votes: play.votes,
      })),
    })),
  };
}
