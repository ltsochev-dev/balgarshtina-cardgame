import { type ClientAction, WS_CLOSE } from '@balgarshtina/protocol';
import { describe, expect, it } from 'vitest';
import type { Connection, Room } from './room';
import { FakeSocket, GatedSnapshotStore, harness, settle } from './test-support';

interface Seat {
  playerId: string;
  token: string;
  socket: FakeSocket;
  connection: Connection;
}

async function connect(room: Room, playerId: string, token: string): Promise<Seat> {
  const socket = new FakeSocket();
  const connection = await room.connect(token, socket);
  if (!connection) throw new Error(`Could not connect ${playerId}`);
  return { playerId, token, socket, connection };
}

async function roomWith(count: number, h = harness()) {
  const created = h.manager.create({ nickname: 'Иван', locale: 'bg' });
  const room = h.manager.get(created.code);
  if (!room) throw new Error('Room missing');
  const seats = [await connect(room, created.playerId, created.playerToken)];
  for (let i = 1; i < count; i++) {
    const joined = await room.join(`Играч ${i}`);
    if (!joined.ok) throw new Error(joined.error);
    seats.push(await connect(room, joined.playerId, joined.playerToken));
  }
  return { ...h, room, code: created.code, seats };
}

let nextRequest = 0;
function send(seat: Seat, action: ClientAction): Promise<string> {
  const id = `r${nextRequest++}`;
  return seat.connection.receive(JSON.stringify({ t: 'action', id, action })).then(() => id);
}

describe('Room: connecting', () => {
  it('sends a full state on connect and marks the player online', async () => {
    const { seats } = await roomWith(1);
    const state = seats[0]?.socket.last('state');
    expect(state?.version).toBe(1);
    expect(state?.view.players).toMatchObject([{ nickname: 'Иван', online: true, isHost: true }]);
  });

  it('closes the socket with 4001 for an unknown token', async () => {
    const { room } = await roomWith(1);
    const socket = new FakeSocket();
    expect(await room.connect('nope', socket)).toBeNull();
    expect(socket.closedWith?.code).toBe(WS_CLOSE.UNAUTHORIZED);
  });

  it('replaces an older socket of the same player with 4000 and ignores it afterwards', async () => {
    const { room, seats } = await roomWith(3);
    const host = seats[0] as Seat;
    const second = await connect(room, host.playerId, host.token);
    expect(host.socket.closedWith?.code).toBe(WS_CLOSE.REPLACED);
    expect(second.socket.last('state').view.playerId).toBe(host.playerId);

    host.socket.clear();
    second.socket.clear();
    await send(host, { type: 'updateSettings', settings: { scoreLimit: 3 } });
    expect(second.socket.received).toEqual([]);
    await host.connection.disconnect();
    expect(room.connectedCount).toBe(3);
    expect(second.socket.received).toEqual([]);
  });

  it('marks a player offline on disconnect and tells the others', async () => {
    const { room, seats } = await roomWith(2);
    const [host, guest] = seats as [Seat, Seat];
    await guest.connection.disconnect();
    expect(room.connectedCount).toBe(1);
    const players = host.socket.last('state').view.players;
    expect(players.find((p) => p.id === guest.playerId)?.online).toBe(false);
  });
});

describe('Room: joining', () => {
  it('rejects a taken nickname, ignoring case', async () => {
    const { room } = await roomWith(1);
    expect(await room.join('иван')).toEqual({ ok: false, error: 'NICKNAME_TAKEN' });
  });

  it('rejects joins once the room is full', async () => {
    const { room, seats } = await roomWith(3);
    await send(seats[0] as Seat, { type: 'updateSettings', settings: { maxPlayers: 3 } });
    expect(await room.join('Късен')).toEqual({ ok: false, error: 'ROOM_FULL' });
  });

  it('tells connected players about the newcomer', async () => {
    const { room, seats } = await roomWith(1);
    await room.join('Мария');
    const host = seats[0] as Seat;
    expect(host.socket.last('state').view.players.map((p) => p.nickname)).toEqual([
      'Иван',
      'Мария',
    ]);
    expect(host.socket.last('event').event.type).toBe('playerJoined');
  });
});

describe('Room: messages', () => {
  it('answers malformed JSON with BAD_REQUEST and no id', async () => {
    const { seats } = await roomWith(1);
    const host = seats[0] as Seat;
    await host.connection.receive('{not json');
    expect(host.socket.last('error')).toMatchObject({ code: 'BAD_REQUEST' });
    expect(host.socket.last('error').id).toBeUndefined();
  });

  it('answers a bad shape with BAD_REQUEST and the request id', async () => {
    const { seats } = await roomWith(1);
    const host = seats[0] as Seat;
    await host.connection.receive(JSON.stringify({ t: 'action', id: 'x1', action: { type: 'x' } }));
    expect(host.socket.last('error')).toMatchObject({ id: 'x1', code: 'BAD_REQUEST' });
  });

  it('sends a game error only to the sender and keeps the version', async () => {
    const { seats } = await roomWith(3);
    const [host, guest] = seats as [Seat, Seat];
    const version = host.socket.last('state').version;
    host.socket.clear();
    const id = await send(guest, { type: 'startGame' });
    expect(guest.socket.last('error')).toEqual({ t: 'error', id, code: 'NOT_HOST' });
    expect(host.socket.received).toEqual([]);
    expect(guest.socket.last('state').version).toBe(version);
  });

  it('acks, then sends each player their own view and the events', async () => {
    const { seats, cards } = await roomWith(3);
    const [host, guest] = seats as [Seat, Seat];
    host.socket.clear();
    const id = await send(host, { type: 'startGame' });

    expect(host.socket.received.map((m) => m.t)).toEqual(['ack', 'state', 'event']);
    expect(host.socket.last('ack').id).toBe(id);
    expect(host.socket.last('event').event).toEqual({ type: 'gameStarted' });
    expect(cards.requests).toEqual([{ ...host.socket.last('state').view.settings }]);

    const hostView = host.socket.last('state').view;
    const guestView = guest.socket.last('state').view;
    expect(hostView.phase).toBe('submitting');
    expect(hostView.hand).toHaveLength(6);
    const guestCards = new Set(guestView.hand.map((card) => card.id));
    expect(hostView.hand.some((card) => guestCards.has(card.id))).toBe(false);
    expect(JSON.stringify(guestView)).not.toContain(hostView.hand[0]?.text);
  });

  it('answers INTERNAL when something outside the rules throws, and keeps working', async () => {
    const h = harness({
      cards: {
        poolFor: () => {
          throw new Error('catalog down');
        },
      },
    });
    const { seats, log } = await roomWith(3, h);
    const host = seats[0] as Seat;
    const id = await send(host, { type: 'startGame' });
    expect(host.socket.last('error')).toEqual({ t: 'error', id, code: 'INTERNAL' });
    expect(log.errors).toHaveLength(1);
    await send(host, { type: 'updateSettings', settings: { scoreLimit: 2 } });
    expect(host.socket.last('state').view.settings.scoreLimit).toBe(2);
  });
});

describe('Room: reaction flood guard', () => {
  it('drops more than 10 reactions a second from one player with RATE_LIMITED', async () => {
    const { seats, clock } = await roomWith(3);
    const [host, guest] = seats as [Seat, Seat];
    const react: ClientAction = { type: 'react', submissionId: 's0', reaction: 'laugh' };
    for (let i = 0; i < 10; i++) {
      await send(host, react);
      expect(host.socket.last('error').code).toBe('WRONG_PHASE');
    }
    await send(host, react);
    expect(host.socket.last('error').code).toBe('RATE_LIMITED');
    await send(guest, react);
    expect(guest.socket.last('error').code).toBe('WRONG_PHASE');
    clock.now += 1_000;
    await send(host, react);
    expect(host.socket.last('error').code).toBe('WRONG_PHASE');
  });
});

describe('Room: leaving and kicking', () => {
  it('closes a kicked player with 4003 and forgets their token', async () => {
    const { room, seats } = await roomWith(3);
    const [host, , kicked] = seats as [Seat, Seat, Seat];
    await send(host, { type: 'kick', playerId: kicked.playerId });
    expect(kicked.socket.closedWith?.code).toBe(WS_CLOSE.KICKED);
    expect(host.socket.last('event').event).toEqual({
      type: 'playerKicked',
      playerId: kicked.playerId,
    });
    const retry = new FakeSocket();
    expect(await room.connect(kicked.token, retry)).toBeNull();
    expect(retry.closedWith?.code).toBe(WS_CLOSE.UNAUTHORIZED);
  });

  it('acks a leave, then closes with 4004', async () => {
    const { room, seats } = await roomWith(3);
    const leaver = seats[1] as Seat;
    leaver.socket.clear();
    const id = await send(leaver, { type: 'leave' });
    expect(leaver.socket.received.map((m) => m.t)).toEqual(['ack']);
    expect(leaver.socket.last('ack').id).toBe(id);
    expect(leaver.socket.closedWith?.code).toBe(WS_CLOSE.LEFT);
    expect(room.connectedCount).toBe(2);
    expect(room.info.playerCount).toBe(2);
  });
});

describe('Room: snapshots', () => {
  it('saves the latest state after every change', async () => {
    const { seats, store, code } = await roomWith(3);
    await send(seats[0] as Seat, { type: 'startGame' });
    await settle();
    const saved = store.snapshots.get(code);
    expect(saved?.version).toBe(seats[0]?.socket.last('state').version);
    expect(saved?.game.phase).toBe('submitting');
    expect(Object.values(saved?.tokenHashes ?? {})).toHaveLength(3);
    expect(JSON.stringify(saved)).not.toContain(seats[0]?.token);
  });

  it('writes one snapshot at a time and skips to the newest', async () => {
    const store = new GatedSnapshotStore();
    const { seats, code } = await roomWith(1, harness({ store }));
    const host = seats[0] as Seat;
    for (const scoreLimit of [2, 3, 4]) {
      await send(host, { type: 'updateSettings', settings: { scoreLimit } });
    }
    expect(store.started).toHaveLength(1);
    store.releaseAll();
    await settle();
    store.releaseAll();
    await settle();
    expect(store.started).toHaveLength(2);
    expect(store.started[1]?.game.settings.scoreLimit).toBe(4);
    expect(store.snapshots.get(code)?.game.settings.scoreLimit).toBe(4);
  });

  it('keeps going when a save fails', async () => {
    const h = harness();
    h.store.save = async () => {
      throw new Error('db down');
    };
    const { seats, log } = await roomWith(1, h);
    await send(seats[0] as Seat, { type: 'updateSettings', settings: { scoreLimit: 2 } });
    await settle();
    expect(log.errors.length).toBeGreaterThan(0);
    expect(seats[0]?.socket.last('state').view.settings.scoreLimit).toBe(2);
  });
});

describe('Room: closing', () => {
  it('closes every socket with 4005, removes the snapshot and refuses new connections', async () => {
    const { room, seats, store, code } = await roomWith(2);
    await room.close();
    for (const seat of seats) expect(seat.socket.closedWith?.code).toBe(WS_CLOSE.ROOM_CLOSED);
    expect(store.snapshots.has(code)).toBe(false);
    const late = new FakeSocket();
    expect(await room.connect(seats[0]?.token ?? '', late)).toBeNull();
    expect(late.closedWith?.code).toBe(WS_CLOSE.ROOM_CLOSED);
    expect(await room.join('Нов')).toEqual({ ok: false, error: 'ROOM_NOT_FOUND' });
  });
});
