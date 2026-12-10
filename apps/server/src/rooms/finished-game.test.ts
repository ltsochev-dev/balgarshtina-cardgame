import { createGame, emptyGameLog, type GameState } from '@balgarshtina/game-core';
import { DEFAULT_SETTINGS } from '@balgarshtina/protocol';
import { describe, expect, it } from 'vitest';
import { finishedGame } from './finished-game';

function over(startedAt: number | null): GameState {
  const game = createGame({ hostId: 'a', nickname: 'Иван', settings: DEFAULT_SETTINGS });
  return {
    ...game,
    phase: 'gameOver',
    gameOver: { reason: 'promptsExhausted', winnerIds: ['a'] },
    log: emptyGameLog(startedAt),
  };
}

describe('finishedGame', () => {
  it('builds the record of a finished game', () => {
    expect(finishedGame('ABCD', over(10), 20)).toMatchObject({
      roomCode: 'ABCD',
      endReason: 'promptsExhausted',
      startedAt: 10,
      endedAt: 20,
      players: [{ playerId: 'a', isWinner: true, leftEarly: false }],
      rounds: [],
    });
  });

  it('is null while the game runs, and for a game without a start time', () => {
    expect(
      finishedGame('ABCD', { ...over(10), phase: 'submitting', gameOver: null }, 20),
    ).toBeNull();
    expect(finishedGame('ABCD', over(null), 20)).toBeNull();
  });
});
