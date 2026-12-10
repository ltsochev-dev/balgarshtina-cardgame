import { describe, expect, it } from 'vitest';
import {
  PLAYER_TOKEN_MAX_LENGTH,
  playerTokenSchema,
  roomCodeInputSchema,
  roomCodeSchema,
} from './room';

describe('roomCodeSchema', () => {
  it('accepts four uppercase letters', () => {
    expect(roomCodeSchema.safeParse('KQZP').success).toBe(true);
  });

  it.each(['kqzp', 'KQZ', 'KQZPA', 'KQ1P', 'КQZP'])('rejects %j', (code) => {
    expect(roomCodeSchema.safeParse(code).success).toBe(false);
  });
});

describe('roomCodeInputSchema', () => {
  it('trims and uppercases', () => {
    expect(roomCodeInputSchema.parse(' kqzp ')).toBe('KQZP');
  });

  it.each(['kqz', 'kq zp', 'ябвг'])('rejects %j', (code) => {
    expect(roomCodeInputSchema.safeParse(code).success).toBe(false);
  });
});

describe('playerTokenSchema', () => {
  it('rejects empty and oversized tokens', () => {
    expect(playerTokenSchema.safeParse('').success).toBe(false);
    expect(playerTokenSchema.safeParse('x'.repeat(PLAYER_TOKEN_MAX_LENGTH + 1)).success).toBe(
      false,
    );
  });
});
