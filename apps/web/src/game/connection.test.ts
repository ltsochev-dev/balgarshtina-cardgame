import { encodeServerMessage, WS_CLOSE } from '@balgarshtina/protocol';
import { describe, expect, it } from 'vitest';
import {
  BACKOFF_MS,
  type ConnectionStatus,
  RoomConnection,
  type SocketLike,
  socketUrl,
  watchSocketUrl,
} from './connection';

class FakeSocket implements SocketLike {
  readyState = 0;
  sent: string[] = [];
  closedWith: number | undefined;
  onopen: ((event: Event) => void) | null = null;
  onmessage: ((event: MessageEvent) => void) | null = null;
  onclose: ((event: CloseEvent) => void) | null = null;
  send(data: string) {
    this.sent.push(data);
  }
  close(code?: number) {
    this.closedWith = code;
  }
  open() {
    this.readyState = 1;
    this.onopen?.(new Event('open'));
  }
  receive(data: string) {
    this.onmessage?.({ data } as MessageEvent);
  }
  drop(code: number) {
    this.readyState = 3;
    this.onclose?.({ code } as CloseEvent);
  }
}

function setup() {
  const sockets: FakeSocket[] = [];
  const timers: { callback: () => void; ms: number }[] = [];
  const statuses: [ConnectionStatus, number | null][] = [];
  const messages: unknown[] = [];
  const connection = new RoomConnection(
    'ws://x/ws',
    {
      message: (message) => messages.push(message),
      status: (status, code) => statuses.push([status, code]),
    },
    {
      createSocket: () => {
        const socket = new FakeSocket();
        sockets.push(socket);
        return socket;
      },
      setTimer: (callback, ms) => timers.push({ callback, ms }),
      clearTimer: () => {},
    },
  );
  return { connection, sockets, timers, statuses, messages };
}

describe('RoomConnection', () => {
  it('builds the socket URL from the page location', () => {
    expect(socketUrl({ protocol: 'https:', host: 'example.bg' }, 'KQZP', 'a b')).toBe(
      'wss://example.bg/ws?room=KQZP&token=a+b',
    );
    expect(socketUrl({ protocol: 'http:', host: 'localhost:5173' }, 'KQZP', 't')).toBe(
      'ws://localhost:5173/ws?room=KQZP&token=t',
    );
    expect(watchSocketUrl({ protocol: 'https:', host: 'example.bg' }, 'KQZP')).toBe(
      'wss://example.bg/ws?room=KQZP&watch=1',
    );
  });

  it('sends quick phrases with the same request ids as actions', () => {
    const { connection, sockets } = setup();
    connection.connect();
    const socket = sockets[0] as FakeSocket;
    expect(connection.sendPhrase('wow')).toBeNull();
    socket.open();
    expect(connection.send({ type: 'startGame' })).toBe('a1');
    expect(connection.sendPhrase('wow')).toBe('a2');
    expect(JSON.parse(socket.sent[1] ?? '')).toEqual({ t: 'phrase', id: 'a2', phraseId: 'wow' });
  });

  it('passes parsed server messages on and sends actions with request ids', () => {
    const { connection, sockets, messages } = setup();
    connection.connect();
    const socket = sockets[0] as FakeSocket;
    expect(connection.send({ type: 'startGame' })).toBeNull();
    socket.open();
    expect(connection.send({ type: 'startGame' })).toBe('a1');
    expect(JSON.parse(socket.sent[0] ?? '')).toEqual({
      t: 'action',
      id: 'a1',
      action: { type: 'startGame' },
    });
    socket.receive(encodeServerMessage({ t: 'ack', id: 'a1' }));
    socket.receive('not json');
    expect(messages).toEqual([{ t: 'ack', id: 'a1' }]);
  });

  it('reconnects with growing backoff after a network drop', () => {
    const { connection, sockets, timers, statuses } = setup();
    connection.connect();
    sockets[0]?.drop(1006);
    expect(statuses.at(-1)).toEqual(['reconnecting', 1006]);
    expect(timers[0]?.ms).toBe(BACKOFF_MS[0]);
    timers[0]?.callback();
    sockets[1]?.drop(1006);
    expect(timers[1]?.ms).toBe(BACKOFF_MS[1]);
    timers[1]?.callback();
    sockets[2]?.open();
    expect(statuses.at(-1)).toEqual(['open', null]);
    sockets[2]?.drop(1001);
    expect(timers[2]?.ms).toBe(BACKOFF_MS[0]);
  });

  it('stops for good on the app close codes', () => {
    const { connection, sockets, timers, statuses } = setup();
    connection.connect();
    sockets[0]?.open();
    sockets[0]?.drop(WS_CLOSE.KICKED);
    expect(statuses.at(-1)).toEqual(['closed', WS_CLOSE.KICKED]);
    expect(timers).toEqual([]);
  });

  it('closes the socket and ignores late events after dispose', () => {
    const { connection, sockets, timers, statuses } = setup();
    connection.connect();
    const socket = sockets[0] as FakeSocket;
    socket.open();
    connection.dispose();
    expect(socket.closedWith).toBe(1000);
    const before = statuses.length;
    socket.drop(1006);
    expect(statuses.length).toBe(before);
    expect(timers).toEqual([]);
  });
});
