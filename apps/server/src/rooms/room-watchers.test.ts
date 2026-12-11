import {
  type ClientAction,
  MAX_WATCHERS,
  PHRASE_COOLDOWN_MS,
  WS_CLOSE,
} from '@balgarshtina/protocol';
import { describe, expect, it } from 'vitest';
import type { Connection, Room, WatcherConnection } from './room';
import { FakeSocket, harness } from './test-support';

interface Seat {
  playerId: string;
  socket: FakeSocket;
  connection: Connection;
}

interface Watcher {
  socket: FakeSocket;
  connection: WatcherConnection;
}

async function seat(room: Room, playerId: string, token: string): Promise<Seat> {
  const socket = new FakeSocket();
  const connection = await room.connect(token, socket);
  if (!connection) throw new Error(`Could not connect ${playerId}`);
  return { playerId, socket, connection };
}

async function watch(room: Room): Promise<Watcher> {
  const socket = new FakeSocket();
  const connection = await room.watch(socket);
  if (!connection) throw new Error('Could not watch');
  return { socket, connection };
}

async function roomWith(count: number, h = harness()) {
  const created = h.manager.create({ nickname: 'Иван', locale: 'bg' });
  const room = h.manager.get(created.code);
  if (!room) throw new Error('Room missing');
  const seats = [await seat(room, created.playerId, created.playerToken)];
  for (let i = 1; i < count; i++) {
    const joined = await room.join(`Играч ${i}`);
    if (!joined.ok) throw new Error(joined.error);
    seats.push(await seat(room, joined.playerId, joined.playerToken));
  }
  return { ...h, room, seats };
}

let nextRequest = 0;
function act(player: Seat, action: ClientAction): Promise<void> {
  return player.connection.receive(
    JSON.stringify({ t: 'action', id: `w${nextRequest++}`, action }),
  );
}

function sayPhrase(player: Seat, phraseId: string, id = `p${nextRequest++}`): Promise<void> {
  return player.connection.receive(JSON.stringify({ t: 'phrase', id, phraseId }));
}

describe('Room: watchers', () => {
  it('sends a watcher the public view at once, without taking a seat', async () => {
    const { room, seats } = await roomWith(2);
    const watcher = await watch(room);
    const state = watcher.socket.last('publicState');
    expect(state.view.players.map((p) => p.nickname)).toEqual(['Иван', 'Играч 1']);
    expect(state.view).not.toHaveProperty('playerId');
    expect(state.view).not.toHaveProperty('hand');
    expect(watcher.socket.all('state')).toEqual([]);
    expect(room.info.playerCount).toBe(2);
    expect(room.connectedCount).toBe(2);
    expect(seats[0]?.socket.last('watchers').count).toBe(1);
  });

  it('sends watchers a new public view after every change, with the players’ version', async () => {
    const { room, seats } = await roomWith(3);
    const watcher = await watch(room);
    const host = seats[0] as Seat;
    await act(host, { type: 'startGame' });
    const state = watcher.socket.last('publicState');
    expect(state.view.phase).toBe('submitting');
    expect(state.version).toBe(host.socket.last('state').version);
    expect(state.view.round?.prompt).toEqual(host.socket.last('state').view.round?.prompt);
    expect(watcher.socket.all('event').map((m) => m.event.type)).toContain('gameStarted');
  });

  it('refuses every message from a watcher with NOT_ALLOWED and changes nothing', async () => {
    const { room, seats } = await roomWith(3);
    const watcher = await watch(room);
    const version = watcher.socket.last('publicState').version;
    seats[1]?.socket.clear();
    await watcher.connection.receive(
      JSON.stringify({ t: 'action', id: 'x1', action: { type: 'startGame' } }),
    );
    await watcher.connection.receive(JSON.stringify({ t: 'phrase', id: 'x2', phraseId: 'wow' }));
    await watcher.connection.receive('nonsense');
    expect(watcher.socket.all('error')).toEqual([
      { t: 'error', id: 'x1', code: 'NOT_ALLOWED' },
      { t: 'error', id: 'x2', code: 'NOT_ALLOWED' },
      { t: 'error', code: 'NOT_ALLOWED' },
    ]);
    expect(watcher.socket.last('publicState').version).toBe(version);
    expect(seats[1]?.socket.received).toEqual([]);
  });

  it(`takes at most ${MAX_WATCHERS} watchers and closes the next with 4006`, async () => {
    const { room } = await roomWith(1);
    for (let i = 0; i < MAX_WATCHERS; i++) await watch(room);
    const extra = new FakeSocket();
    expect(await room.watch(extra)).toBeNull();
    expect(extra.closedWith?.code).toBe(WS_CLOSE.TOO_MANY_WATCHERS);
    expect(room.watcherCount).toBe(MAX_WATCHERS);
  });

  it('tells players how many watch, on connect and whenever it changes', async () => {
    const { room, seats } = await roomWith(2);
    const host = seats[0] as Seat;
    expect(host.socket.last('watchers').count).toBe(0);
    const first = await watch(room);
    await watch(room);
    expect(host.socket.last('watchers').count).toBe(2);
    await first.connection.disconnect();
    await first.connection.disconnect();
    expect(host.socket.all('watchers').map((m) => m.count)).toEqual([0, 1, 2, 1]);
    expect(room.summary(0).watcherCount).toBe(1);
  });

  it('does not keep an empty room alive', async () => {
    const { room, seats, manager, clock } = await roomWith(1);
    await watch(room);
    await seats[0]?.connection.disconnect();
    clock.now += 31 * 60_000;
    await manager.sweepIdle();
    expect(manager.get(room.code)).toBeUndefined();
  });

  it('closes watchers with 4005 when the room closes, and refuses new ones', async () => {
    const { room } = await roomWith(1);
    const watcher = await watch(room);
    await room.close();
    expect(watcher.socket.closedWith?.code).toBe(WS_CLOSE.ROOM_CLOSED);
    const late = new FakeSocket();
    expect(await room.watch(late)).toBeNull();
    expect(late.closedWith?.code).toBe(WS_CLOSE.ROOM_CLOSED);
  });
});

describe('Room: quick phrases', () => {
  it('acks the sender and sends the phrase to every player and watcher, without a new state', async () => {
    const { room, seats } = await roomWith(2);
    const watcher = await watch(room);
    const [host, guest] = seats as [Seat, Seat];
    const version = host.socket.last('state').version;
    await sayPhrase(guest, 'boughtJudge', 'q1');
    const event = { type: 'phrase', playerId: guest.playerId, phraseId: 'boughtJudge' };
    expect(guest.socket.all('ack')).toContainEqual({ t: 'ack', id: 'q1' });
    for (const socket of [host.socket, guest.socket, watcher.socket]) {
      expect(socket.last('event').event).toEqual(event);
    }
    expect(host.socket.last('state').version).toBe(version);
    expect(room.snapshot().version).toBe(version);
  });

  it('works in the lobby and during a game', async () => {
    const { seats } = await roomWith(3);
    const host = seats[0] as Seat;
    const guest = seats[1] as Seat;
    await sayPhrase(host, 'hurry');
    await act(host, { type: 'startGame' });
    await sayPhrase(guest, 'wow');
    expect(host.socket.all('event').filter((m) => m.event.type === 'phrase')).toHaveLength(2);
  });

  it('allows one phrase every 3 seconds per player; more gets RATE_LIMITED', async () => {
    const { seats, clock } = await roomWith(2);
    const [host, guest] = seats as [Seat, Seat];
    await sayPhrase(host, 'wow', 'q1');
    await sayPhrase(host, 'again', 'q2');
    await sayPhrase(guest, 'genius', 'q3');
    expect(host.socket.all('error')).toEqual([{ t: 'error', id: 'q2', code: 'RATE_LIMITED' }]);
    expect(guest.socket.all('error')).toEqual([]);
    clock.now += PHRASE_COOLDOWN_MS;
    await sayPhrase(host, 'again', 'q4');
    expect(host.socket.all('ack').map((m) => m.id)).toContain('q4');
    const phrases = guest.socket.all('event').filter((m) => m.event.type === 'phrase');
    expect(phrases.map((m) => m.event)).toMatchObject([
      { phraseId: 'wow' },
      { phraseId: 'genius' },
      { phraseId: 'again' },
    ]);
  });

  it('answers a phrase that is not on the list with BAD_REQUEST', async () => {
    const { seats } = await roomWith(2);
    const [host, guest] = seats as [Seat, Seat];
    await sayPhrase(host, 'Купен съдия!', 'q1');
    expect(host.socket.last('error')).toMatchObject({ id: 'q1', code: 'BAD_REQUEST' });
    expect(guest.socket.all('event')).toEqual([]);
  });
});
