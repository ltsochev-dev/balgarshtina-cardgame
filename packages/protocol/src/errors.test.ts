import { describe, expect, expectTypeOf, it } from 'vitest';
import { type ErrorCode, errorCodeSchema, transportErrorCodeSchema } from './errors';
import { type GameErrorCode, gameErrorCodeSchema } from './game';

describe('errorCodeSchema', () => {
  it('contains every game and transport code', () => {
    expect(new Set(errorCodeSchema.options)).toEqual(
      new Set([...gameErrorCodeSchema.options, ...transportErrorCodeSchema.options]),
    );
  });

  it('has no code in both groups', () => {
    const transport = new Set<string>(transportErrorCodeSchema.options);
    expect(gameErrorCodeSchema.options.filter((code) => transport.has(code))).toEqual([]);
  });

  it('rejects unknown codes', () => {
    expect(errorCodeSchema.safeParse('NOT_YOUR_TURN').success).toBe(false);
  });

  it('is a supertype of GameErrorCode', () => {
    expectTypeOf<GameErrorCode>().toExtend<ErrorCode>();
  });
});
