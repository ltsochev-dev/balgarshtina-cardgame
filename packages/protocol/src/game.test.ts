import { describe, expect, expectTypeOf, it } from 'vitest';
import { DEFAULT_SETTINGS } from './constants';
import {
  type ClientAction,
  clientActionSchema,
  gameErrorCodeSchema,
  gameEventSchema,
  type PlayerView,
  playerViewSchema,
  promptCardSchema,
  settingsSchema,
} from './game';
import { samplePlayerView } from './test-fixtures';

describe('promptCardSchema', () => {
  it('accepts a blank count equal to pick', () => {
    expect(
      promptCardSchema.safeParse({ id: 'q', text: '___ и ___', pick: 2, draw: 0 }).success,
    ).toBe(true);
  });

  it('counts runs of three or more underscores as one blank', () => {
    expect(
      promptCardSchema.safeParse({ id: 'q', text: 'А _____.', pick: 1, draw: 0 }).success,
    ).toBe(true);
  });

  it('rejects a blank count different from pick', () => {
    const result = promptCardSchema.safeParse({ id: 'q', text: 'Само ___.', pick: 2, draw: 0 });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.path).toEqual(['text']);
  });

  it('does not count two underscores as a blank', () => {
    expect(promptCardSchema.safeParse({ id: 'q', text: 'Нищо __', pick: 1, draw: 0 }).success).toBe(
      false,
    );
  });

  it('rejects pick outside 1 to 3', () => {
    expect(
      promptCardSchema.safeParse({ id: 'q', text: '___ ___ ___ ___', pick: 4, draw: 0 }).success,
    ).toBe(false);
  });
});

describe('settingsSchema', () => {
  it('accepts the defaults', () => {
    expect(settingsSchema.parse(DEFAULT_SETTINGS)).toEqual(DEFAULT_SETTINGS);
  });

  it('rejects repeated pack ids', () => {
    expect(settingsSchema.safeParse({ ...DEFAULT_SETTINGS, packIds: ['a', 'a'] }).success).toBe(
      false,
    );
  });

  it('accepts both modes and rejects others', () => {
    expect(settingsSchema.safeParse({ ...DEFAULT_SETTINGS, mode: 'vote' }).success).toBe(true);
    expect(settingsSchema.safeParse({ ...DEFAULT_SETTINGS, mode: 'chaos' }).success).toBe(false);
  });

  it('rejects a hand size out of range', () => {
    expect(settingsSchema.safeParse({ ...DEFAULT_SETTINGS, handSize: 2 }).success).toBe(false);
  });
});

describe('clientActionSchema', () => {
  it.each<ClientAction>([
    { type: 'updateSettings', settings: { scoreLimit: 10 } },
    { type: 'startGame' },
    { type: 'kick', playerId: 'p2' },
    { type: 'submit', cardIds: ['c1', 'c2'] },
    { type: 'reveal', submissionId: 's1' },
    { type: 'pick', submissionId: 's1' },
    { type: 'vote', submissionId: 's1' },
    { type: 'swapHand' },
    { type: 'react', submissionId: 's1', reaction: 'fire' },
    { type: 'nextRound' },
    { type: 'skipPlayer', playerId: 'p3' },
    { type: 'skipRound' },
    { type: 'playAgain' },
    { type: 'leave' },
  ])('accepts $type', (action) => {
    expect(clientActionSchema.parse(action)).toEqual(action);
  });

  it.each([
    { type: 'unknown' },
    { type: 'submit', cardIds: [] },
    { type: 'submit', cardIds: ['a', 'b', 'c', 'd'] },
    { type: 'kick' },
    { type: 'kick', playerId: '' },
    { type: 'react', submissionId: 's1', reaction: 'heart' },
    { type: 'react', submissionId: 's1' },
    { type: 'vote' },
    { type: 'updateSettings', settings: { mode: 'chaos' } },
    { type: 'updateSettings', settings: { handSize: 100 } },
    {},
  ])('rejects %j', (action) => {
    expect(clientActionSchema.safeParse(action).success).toBe(false);
  });

  it('rejects unknown keys', () => {
    expect(clientActionSchema.safeParse({ type: 'startGame', extra: 1 }).success).toBe(false);
    expect(
      clientActionSchema.safeParse({ type: 'updateSettings', settings: { handSize: 6, x: 1 } })
        .success,
    ).toBe(false);
  });

  it('rejects an updateSettings without settings', () => {
    expect(clientActionSchema.safeParse({ type: 'updateSettings', settings: {} }).success).toBe(
      false,
    );
  });

  it('rejects repeated card ids in submit', () => {
    expect(clientActionSchema.safeParse({ type: 'submit', cardIds: ['c1', 'c1'] }).success).toBe(
      false,
    );
  });

  it('rejects ids longer than the limit', () => {
    expect(clientActionSchema.safeParse({ type: 'kick', playerId: 'x'.repeat(65) }).success).toBe(
      false,
    );
  });

  it('narrows by type', () => {
    expectTypeOf<Extract<ClientAction, { type: 'submit' }>>().toEqualTypeOf<{
      type: 'submit';
      cardIds: string[];
    }>();
  });
});

describe('playerViewSchema', () => {
  it('accepts a full judging view', () => {
    expect(playerViewSchema.parse(samplePlayerView)).toEqual(samplePlayerView);
  });

  it('accepts a game over view', () => {
    const view: PlayerView = {
      ...samplePlayerView,
      phase: 'gameOver',
      round: null,
      gameOver: {
        reason: 'scoreLimit',
        winnerIds: ['p1'],
        awards: [{ kind: 'laughs', players: [{ id: 'p1', nickname: 'Иван' }], count: 3 }],
        cardOfTheGame: {
          roundNumber: 2,
          prompt: { id: 'q1', text: 'Най-хубавото на лятото: ___.', pick: 1, draw: 0 },
          cards: [{ id: 'r9', text: 'Ракия' }],
          player: { id: 'p1', nickname: 'Иван' },
          reactions: { laugh: 3, fire: 1, skull: 0, down: 0 },
        },
      },
    };
    expect(playerViewSchema.parse(view)).toEqual(view);
  });

  it('rejects an award nobody earned, and more than four awards', () => {
    const gameOver = { reason: 'scoreLimit', winnerIds: ['p1'], cardOfTheGame: null } as const;
    const award = { kind: 'fire', players: [{ id: 'p1', nickname: 'Иван' }], count: 1 } as const;
    const withAwards = (awards: unknown[]) =>
      playerViewSchema.safeParse({ ...samplePlayerView, gameOver: { ...gameOver, awards } })
        .success;
    expect(withAwards([award])).toBe(true);
    expect(withAwards([{ ...award, players: [] }])).toBe(false);
    expect(withAwards([{ ...award, count: 0 }])).toBe(false);
    expect(withAwards([award, award, award, award, award])).toBe(false);
  });

  it('accepts a voting result with vote counts, voters and several winners', () => {
    const view: PlayerView = {
      ...samplePlayerView,
      phase: 'roundResult',
      settings: { ...DEFAULT_SETTINGS, mode: 'vote' },
      round: {
        number: 2,
        judgeId: null,
        prompt: { id: 'q1', text: 'Най-хубавото на лятото: ___.', pick: 1, draw: 0 },
        submittedCount: 2,
        submissions: [
          {
            id: 's1',
            revealed: true,
            cards: [{ id: 'r1', text: 'Баба ми на дискотека' }],
            playerId: 'p1',
            reactions: { counts: { laugh: 0, fire: 0, skull: 0, down: 0 }, mine: [] },
            votes: 1,
            voterIds: ['p2'],
          },
          {
            id: 's2',
            revealed: true,
            cards: [{ id: 'r9', text: 'Ракия' }],
            playerId: 'p2',
            reactions: { counts: { laugh: 0, fire: 0, skull: 0, down: 0 }, mine: [] },
            votes: 1,
            voterIds: ['p1'],
          },
        ],
        mySubmission: [{ id: 'r1', text: 'Баба ми на дискотека' }],
        winners: [
          { playerId: 'p1', submissionId: 's1' },
          { playerId: 'p2', submissionId: 's2' },
        ],
        voterIds: ['p1', 'p2'],
        myVote: 's2',
      },
    };
    expect(playerViewSchema.parse(view)).toEqual(view);
  });

  it('rejects an unknown phase', () => {
    expect(playerViewSchema.safeParse({ ...samplePlayerView, phase: 'paused' }).success).toBe(
      false,
    );
  });

  it('rejects a negative score', () => {
    const [player] = samplePlayerView.players;
    expect(
      playerViewSchema.safeParse({ ...samplePlayerView, players: [{ ...player, score: -1 }] })
        .success,
    ).toBe(false);
  });
});

describe('gameEventSchema', () => {
  it('accepts roundWon', () => {
    expect(
      gameEventSchema.safeParse({
        type: 'roundWon',
        playerId: 'p1',
        submissionId: 's1',
        cards: [{ id: 'r1', text: 'Ракия' }],
      }).success,
    ).toBe(true);
  });

  it('rejects gameOver with an unknown reason', () => {
    expect(
      gameEventSchema.safeParse({ type: 'gameOver', reason: 'boredom', winnerIds: [] }).success,
    ).toBe(false);
  });
});

describe('gameErrorCodeSchema', () => {
  it('rejects unknown codes', () => {
    expect(gameErrorCodeSchema.safeParse('NOT_YOUR_TURN').success).toBe(false);
  });
});
