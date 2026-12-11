import { describe, expect, expectTypeOf, it } from 'vitest';
import {
  createRoomRequestSchema,
  createRoomResponseSchema,
  httpErrorBodySchema,
  joinRoomRequestSchema,
  packsQuerySchema,
  packsResponseSchema,
  type RoomInfoResponse,
  roomInfoResponseSchema,
  roomParamsSchema,
} from './http';

describe('createRoomRequestSchema', () => {
  it('normalizes the nickname', () => {
    expect(createRoomRequestSchema.parse({ nickname: '  Мария ', locale: 'bg' })).toEqual({
      nickname: 'Мария',
      locale: 'bg',
    });
  });

  it.each([
    { nickname: 'Мария', locale: 'de' },
    { nickname: '   ', locale: 'bg' },
    { nickname: 'Мария' },
    { nickname: 'Мария', locale: 'bg', isHost: true },
  ])('rejects %j', (body) => {
    expect(createRoomRequestSchema.safeParse(body).success).toBe(false);
  });
});

describe('createRoomResponseSchema', () => {
  it('requires an uppercase room code', () => {
    const body = { code: 'KQZP', playerId: 'p1', playerToken: 'tok' };
    expect(createRoomResponseSchema.safeParse(body).success).toBe(true);
    expect(createRoomResponseSchema.safeParse({ ...body, code: 'kqzp' }).success).toBe(false);
  });
});

describe('joinRoomRequestSchema', () => {
  it('accepts a nickname and rejects extra keys', () => {
    expect(joinRoomRequestSchema.safeParse({ nickname: 'Пешо' }).success).toBe(true);
    expect(joinRoomRequestSchema.safeParse({ nickname: 'Пешо', score: 99 }).success).toBe(false);
  });
});

describe('roomParamsSchema', () => {
  it('normalizes the room code', () => {
    expect(roomParamsSchema.parse({ code: 'kqzp' })).toEqual({ code: 'KQZP' });
  });
});

describe('roomInfoResponseSchema', () => {
  it('accepts a missing room without details', () => {
    expect(roomInfoResponseSchema.parse({ exists: false })).toEqual({ exists: false });
  });

  it('accepts an existing room with details', () => {
    const body: RoomInfoResponse = {
      exists: true,
      phase: 'lobby',
      playerCount: 3,
      maxPlayers: 10,
      locale: 'bg',
    };
    expect(roomInfoResponseSchema.parse(body)).toEqual(body);
  });

  it('rejects an existing room without details', () => {
    expect(roomInfoResponseSchema.safeParse({ exists: true }).success).toBe(false);
  });

  it('narrows on exists', () => {
    expectTypeOf<Extract<RoomInfoResponse, { exists: true }>['phase']>().toEqualTypeOf<
      'lobby' | 'submitting' | 'judging' | 'voting' | 'roundResult' | 'gameOver'
    >();
  });
});

describe('packsQuerySchema', () => {
  it('defaults to bg', () => {
    expect(packsQuerySchema.parse({})).toEqual({ locale: 'bg' });
  });

  it('rejects an unsupported locale', () => {
    expect(packsQuerySchema.safeParse({ locale: 'fr' }).success).toBe(false);
  });
});

describe('packsResponseSchema', () => {
  it('accepts a pack list', () => {
    const body = {
      packs: [
        {
          id: '1',
          slug: 'base',
          name: 'Основно',
          description: null,
          nsfw: false,
          promptCount: 90,
          responseCount: 400,
        },
      ],
    };
    expect(packsResponseSchema.parse(body)).toEqual(body);
  });

  it('rejects negative counts', () => {
    expect(
      packsResponseSchema.safeParse({
        packs: [
          {
            id: '1',
            slug: 'base',
            name: 'Основно',
            description: null,
            nsfw: false,
            promptCount: -1,
            responseCount: 0,
          },
        ],
      }).success,
    ).toBe(false);
  });
});

describe('httpErrorBodySchema', () => {
  it('accepts game and transport codes', () => {
    expect(httpErrorBodySchema.safeParse({ code: 'ROOM_FULL' }).success).toBe(true);
    expect(httpErrorBodySchema.safeParse({ code: 'ROOM_NOT_FOUND', message: 'x' }).success).toBe(
      true,
    );
  });

  it('rejects unknown codes', () => {
    expect(httpErrorBodySchema.safeParse({ code: 'NOPE' }).success).toBe(false);
  });
});
