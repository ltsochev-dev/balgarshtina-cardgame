import { describe, expect, expectTypeOf, it } from 'vitest';
import { samplePlayerView, samplePublicView } from './test-fixtures';
import {
  type ClientMessage,
  encodeClientMessage,
  encodeServerMessage,
  MAX_CLIENT_MESSAGE_LENGTH,
  parseClientMessage,
  parseServerMessage,
  REQUEST_ID_MAX_LENGTH,
  type ServerMessage,
  shouldReconnect,
  WS_CLOSE,
  wsQuerySchema,
  wsWatchQuerySchema,
} from './ws';

describe('parseClientMessage', () => {
  it('parses a valid action message', () => {
    const message: ClientMessage = {
      t: 'action',
      id: 'a17',
      action: { type: 'submit', cardIds: ['c12'] },
    };
    expect(parseClientMessage(encodeClientMessage(message))).toEqual({ ok: true, message });
  });

  it('parses a quick phrase', () => {
    const message: ClientMessage = { t: 'phrase', id: 'a3', phraseId: 'boughtJudge' };
    expect(parseClientMessage(encodeClientMessage(message))).toEqual({ ok: true, message });
  });

  it('rejects a phrase that is not on the list and keeps the request id', () => {
    const raw = JSON.stringify({ t: 'phrase', id: 'a4', phraseId: 'Здравей!' });
    expect(parseClientMessage(raw)).toMatchObject({
      ok: false,
      reason: 'INVALID_SHAPE',
      requestId: 'a4',
    });
  });

  it('reports invalid JSON', () => {
    expect(parseClientMessage('{nope')).toMatchObject({ ok: false, reason: 'INVALID_JSON' });
  });

  it('reports an unknown t', () => {
    expect(parseClientMessage(JSON.stringify({ t: 'hello', id: 'a1' }))).toMatchObject({
      ok: false,
      reason: 'INVALID_SHAPE',
      requestId: 'a1',
    });
  });

  it('reports a wrong action and keeps the request id', () => {
    const raw = JSON.stringify({ t: 'action', id: 'a2', action: { type: 'submit', cardIds: [] } });
    expect(parseClientMessage(raw)).toMatchObject({
      ok: false,
      reason: 'INVALID_SHAPE',
      requestId: 'a2',
    });
  });

  it('omits the request id when it is not valid', () => {
    const result = parseClientMessage(JSON.stringify({ t: 'action', id: 7, action: {} }));
    expect(result.ok).toBe(false);
    expect(result).not.toHaveProperty('requestId');
  });

  it.each([
    ['missing id', { t: 'action', action: { type: 'startGame' } }],
    ['empty id', { t: 'action', id: '', action: { type: 'startGame' } }],
    [
      'long id',
      { t: 'action', id: 'x'.repeat(REQUEST_ID_MAX_LENGTH + 1), action: { type: 'startGame' } },
    ],
    ['extra key', { t: 'action', id: 'a', action: { type: 'startGame' }, playerId: 'p2' }],
    ['array', [1, 2]],
    ['null', null],
    ['string', 'action'],
  ])('rejects %s', (_label, value) => {
    expect(parseClientMessage(JSON.stringify(value))).toMatchObject({
      ok: false,
      reason: 'INVALID_SHAPE',
    });
  });

  it('rejects messages over the size limit before parsing', () => {
    const raw = JSON.stringify({
      t: 'action',
      id: 'a',
      action: { type: 'kick', playerId: 'x'.repeat(MAX_CLIENT_MESSAGE_LENGTH) },
    });
    expect(parseClientMessage(raw)).toMatchObject({ ok: false, reason: 'TOO_LARGE' });
  });
});

describe('parseServerMessage', () => {
  it.each<ServerMessage>([
    { t: 'state', version: 42, view: samplePlayerView },
    { t: 'ack', id: 'a17' },
    { t: 'error', id: 'a17', code: 'WRONG_PHASE' },
    { t: 'error', code: 'BAD_REQUEST', message: 'Message is not valid JSON' },
    { t: 'event', event: { type: 'playerJoined', playerId: 'p4' } },
    { t: 'event', event: { type: 'phrase', playerId: 'p4', phraseId: 'wow' } },
    { t: 'publicState', version: 7, view: samplePublicView },
    { t: 'watchers', count: 2 },
  ])('round-trips $t', (message) => {
    expect(parseServerMessage(encodeServerMessage(message))).toEqual({ ok: true, message });
  });

  it.each([
    ['invalid JSON', 'not json', 'INVALID_JSON'],
    ['unknown t', JSON.stringify({ t: 'pong' }), 'INVALID_SHAPE'],
    [
      'negative version',
      JSON.stringify({ t: 'state', version: -1, view: samplePlayerView }),
      'INVALID_SHAPE',
    ],
    ['unknown error code', JSON.stringify({ t: 'error', code: 'NOT_YOUR_TURN' }), 'INVALID_SHAPE'],
    ['unknown event', JSON.stringify({ t: 'event', event: { type: 'confetti' } }), 'INVALID_SHAPE'],
  ])('rejects %s', (_label, raw, reason) => {
    expect(parseServerMessage(raw)).toMatchObject({ ok: false, reason });
  });

  it('ignores unknown keys from a newer server', () => {
    const result = parseServerMessage(JSON.stringify({ t: 'ack', id: 'a1', serverTime: 1 }));
    expect(result).toEqual({ ok: true, message: { t: 'ack', id: 'a1' } });
  });

  it('narrows on t', () => {
    expectTypeOf<Extract<ServerMessage, { t: 'state' }>['version']>().toEqualTypeOf<number>();
  });
});

describe('wsQuerySchema', () => {
  it('normalizes the room code', () => {
    expect(wsQuerySchema.parse({ room: 'kqzp', token: 'tok' })).toEqual({
      room: 'KQZP',
      token: 'tok',
    });
  });

  it.each([
    { room: 'KQZP' },
    { token: 'tok' },
    { room: 'KQ', token: 'tok' },
    { room: 'KQZP', token: '' },
  ])('rejects %j', (query) => {
    expect(wsQuerySchema.safeParse(query).success).toBe(false);
  });
});

describe('wsWatchQuerySchema', () => {
  it('normalizes the room code and needs no token', () => {
    expect(wsWatchQuerySchema.parse({ room: 'kqzp', watch: '1' })).toEqual({
      room: 'KQZP',
      watch: '1',
    });
  });

  it.each([{ room: 'KQZP' }, { room: 'KQZP', watch: '0' }, { watch: '1' }])(
    'rejects %j',
    (query) => {
      expect(wsWatchQuerySchema.safeParse(query).success).toBe(false);
    },
  );
});

describe('WS_CLOSE', () => {
  it('uses distinct codes in the application range', () => {
    const codes = Object.values(WS_CLOSE);
    expect(new Set(codes).size).toBe(codes.length);
    for (const code of codes) {
      expect(code).toBeGreaterThanOrEqual(4000);
      expect(code).toBeLessThan(5000);
    }
  });

  it('keeps the documented codes', () => {
    expect(WS_CLOSE.REPLACED).toBe(4000);
    expect(WS_CLOSE.UNAUTHORIZED).toBe(4001);
  });

  it('reconnects only after closes the server did not choose', () => {
    expect(shouldReconnect(1006)).toBe(true);
    expect(shouldReconnect(1001)).toBe(true);
    expect(shouldReconnect(1011)).toBe(true);
    for (const code of Object.values(WS_CLOSE)) {
      expect(shouldReconnect(code)).toBe(false);
    }
  });
});
