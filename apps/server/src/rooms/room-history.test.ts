import type { ClientAction } from '@balgarshtina/protocol';
import { describe, expect, it } from 'vitest';
import { MemoryGameHistoryStore } from './memory-history-store';
import type { FinishedGame } from './ports';
import type { Connection, Room } from './room';
import { RoomManager } from './room-manager';
import { FakeSocket, type Harness, harness, settle } from './test-support';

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

async function roomWith(count: number, h: Harness = harness()) {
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
async function send(seat: Seat, action: ClientAction): Promise<void> {
  const id = `h${nextRequest++}`;
  await seat.connection.receive(JSON.stringify({ t: 'action', id, action }));
  const answer = seat.socket.received.find(
    (message) => (message.t === 'ack' || message.t === 'error') && message.id === id,
  );
  if (answer?.t !== 'ack') throw new Error(`${action.type} was not acked`);
}

function viewOf(seat: Seat) {
  return seat.socket.last('state').view;
}

/** Everyone in the round plays their first cards; the judge reveals all and picks the winner's play. */
async function playRound(seats: Seat[], winnerId?: string): Promise<void> {
  const round = viewOf(seats[0] as Seat).round;
  if (!round) throw new Error('No round');
  const judge = seats.find((seat) => seat.playerId === round.judgeId) as Seat;
  for (const seat of seats) {
    if (seat === judge) continue;
    const hand = viewOf(seat).hand;
    await send(seat, {
      type: 'submit',
      cardIds: hand.slice(0, round.prompt.pick).map((c) => c.id),
    });
  }
  for (const submission of viewOf(judge).round?.submissions ?? []) {
    await send(judge, { type: 'reveal', submissionId: submission.id });
  }
  const players = seats.filter((seat) => seat !== judge);
  const winner = players.find((seat) => seat.playerId === winnerId) ?? (players[0] as Seat);
  const winnerCards = viewOf(winner).round?.mySubmission?.map((card) => card.id) ?? [];
  const submissions = viewOf(judge).round?.submissions ?? [];
  const picked = submissions.find(
    (s) => s.revealed && s.cards?.map((card) => card.id).join() === winnerCards.join(),
  );
  if (!picked) throw new Error('Winning submission not found');
  await send(judge, { type: 'pick', submissionId: picked.id });
}

async function startedRoom(count = 3, h: Harness = harness(), scoreLimit = 1) {
  const setup = await roomWith(count, h);
  const host = setup.seats[0] as Seat;
  await send(host, { type: 'updateSettings', settings: { scoreLimit } });
  setup.clock.now = 2_000_000;
  await send(host, { type: 'startGame' });
  setup.clock.now = 2_500_000;
  return setup;
}

function onlyGame(games: FinishedGame[]): FinishedGame {
  expect(games).toHaveLength(1);
  return games[0] as FinishedGame;
}

describe('Room: game history', () => {
  it('saves a game once it reaches gameOver, with players, rounds and plays', async () => {
    const { seats, history, code, room } = await startedRoom(3);
    const [, first, second] = seats as [Seat, Seat, Seat];
    await playRound(seats, second.playerId);
    await room.flush();

    const game = onlyGame(history.games);
    expect(game).toMatchObject({
      roomCode: code,
      locale: 'bg',
      endReason: 'scoreLimit',
      startedAt: 2_000_000,
      endedAt: 2_500_000,
    });
    expect(game.settings.scoreLimit).toBe(1);
    expect(game.players).toEqual([
      {
        playerId: seats[0]?.playerId,
        nickname: 'Иван',
        score: 0,
        isWinner: false,
        leftEarly: false,
      },
      {
        playerId: first.playerId,
        nickname: 'Играч 1',
        score: 0,
        isWinner: false,
        leftEarly: false,
      },
      {
        playerId: second.playerId,
        nickname: 'Играч 2',
        score: 1,
        isWinner: true,
        leftEarly: false,
      },
    ]);
    expect(game.rounds).toHaveLength(1);
    const [round] = game.rounds;
    expect(round).toMatchObject({
      number: 1,
      mode: 'judge',
      judgeId: seats[0]?.playerId,
      winnerIds: [second.playerId],
    });
    expect(round?.promptId).toBe(viewOf(first).round?.prompt.id);
    expect(round?.plays.map((play) => [play.playerId, play.won]).sort()).toEqual(
      [
        [first.playerId, false],
        [second.playerId, true],
      ].sort(),
    );
    const secondPlay = round?.plays.find((play) => play.playerId === second.playerId);
    expect(secondPlay?.cardIds).toEqual(viewOf(second).round?.mySubmission?.map((c) => c.id));
  });

  it('saves a voted round with its mode, no judge, every winner and the votes', async () => {
    const setup = await roomWith(3);
    const { seats, history, room } = setup;
    const [host, first, second] = seats as [Seat, Seat, Seat];
    await send(host, { type: 'updateSettings', settings: { scoreLimit: 1, mode: 'vote' } });
    setup.clock.now = 2_000_000;
    await send(host, { type: 'startGame' });
    for (const seat of seats) {
      const view = viewOf(seat);
      await send(seat, {
        type: 'submit',
        cardIds: view.hand.slice(0, view.round?.prompt.pick).map((c) => c.id),
      });
    }
    expect(viewOf(host).phase).toBe('voting');
    const submissionOf = (owner: Seat) => {
      const mine = viewOf(owner)
        .round?.mySubmission?.map((c) => c.id)
        .join();
      const found = viewOf(host).round?.submissions.find(
        (s) => s.cards?.map((c) => c.id).join() === mine,
      );
      if (!found) throw new Error('Submission not found');
      return found.id;
    };
    await send(host, { type: 'vote', submissionId: submissionOf(first) });
    await send(first, { type: 'vote', submissionId: submissionOf(host) });
    await send(second, { type: 'vote', submissionId: submissionOf(first) });
    await room.flush();

    const game = onlyGame(history.games);
    expect(game.players.filter((p) => p.isWinner).map((p) => p.playerId)).toEqual([first.playerId]);
    const [round] = game.rounds;
    expect(round).toMatchObject({ mode: 'vote', judgeId: null, winnerIds: [first.playerId] });
    expect(
      Object.fromEntries(round?.plays.map((p) => [p.playerId, [p.votes, p.won]]) ?? []),
    ).toEqual({
      [host.playerId]: [1, false],
      [first.playerId]: [2, true],
      [second.playerId]: [0, false],
    });
  });

  it('records skipped rounds and players who left, and saves a game ended by leaving', async () => {
    const { seats, history, room } = await startedRoom(4);
    const [host, first, second, third] = seats as [Seat, Seat, Seat, Seat];
    await send(first, {
      type: 'submit',
      cardIds: viewOf(first)
        .hand.slice(0, viewOf(first).round?.prompt.pick)
        .map((c) => c.id),
    });
    await send(host, { type: 'skipRound' });
    await send(third, { type: 'leave' });
    await send(second, { type: 'leave' });
    await room.flush();

    const game = onlyGame(history.games);
    expect(game.endReason).toBe('notEnoughPlayers');
    expect(game.rounds.map((r) => [r.number, r.winnerIds, r.plays.length])).toEqual([
      [1, [], 1],
      [2, [], 0],
    ]);
    expect(game.players.filter((p) => p.leftEarly).map((p) => p.playerId)).toEqual([
      third.playerId,
      second.playerId,
    ]);
  });

  it('saves each game of the room as its own record after playAgain', async () => {
    const { seats, history, room } = await startedRoom(3);
    const host = seats[0] as Seat;
    await playRound(seats);
    await send(host, { type: 'playAgain' });
    await send(host, { type: 'startGame' });
    await playRound(seats);
    await room.flush();
    expect(history.games).toHaveLength(2);
    expect(history.games.map((game) => game.rounds.length)).toEqual([1, 1]);
  });

  it('saves nothing for a game closed before it ended', async () => {
    const { seats, history, room } = await roomWith(3);
    await send(seats[0] as Seat, { type: 'startGame' });
    await room.close();
    expect(history.games).toEqual([]);
  });

  it('does not hold up the room while saving, and flush waits for the save', async () => {
    let release = () => {};
    const store = new MemoryGameHistoryStore();
    const saveGame = store.saveGame.bind(store);
    store.saveGame = async (game) => {
      await new Promise<void>((resolve) => {
        release = resolve;
      });
      await saveGame(game);
    };
    const { seats, room } = await startedRoom(3, harness({ history: store }));
    await playRound(seats);
    await send(seats[0] as Seat, { type: 'playAgain' });
    expect(viewOf(seats[0] as Seat).phase).toBe('lobby');
    expect(store.games).toEqual([]);

    let flushed = false;
    const flushing = room.flush().then(() => {
      flushed = true;
    });
    await settle();
    expect(flushed).toBe(false);
    release();
    await flushing;
    expect(store.games).toHaveLength(1);
  });

  it('logs a failed save and keeps the room going', async () => {
    const h = harness();
    h.history.saveGame = async () => {
      throw new Error('db down');
    };
    const { seats, log, room } = await startedRoom(3, h);
    await playRound(seats);
    await room.flush();
    expect(log.errors.map((e) => e.message)).toContain('Saving the finished game failed');
    await send(seats[0] as Seat, { type: 'playAgain' });
  });

  it('keeps the rounds played before a restart', async () => {
    const before = await startedRoom(3, harness(), 2);
    const [host, first, second] = before.seats as [Seat, Seat, Seat];
    await playRound(before.seats, first.playerId);
    await send(host, { type: 'nextRound' });
    await before.manager.shutdown();

    const after = new RoomManager({
      store: before.store,
      history: before.history,
      cards: before.cards,
      log: before.log,
      now: () => 3_000_000,
    });
    await after.restore();
    const room = after.get(before.code) as Room;
    const seats = [
      await connect(room, host.playerId, host.token),
      await connect(room, first.playerId, first.token),
      await connect(room, second.playerId, second.token),
    ];
    await playRound(seats, second.playerId);
    await send(seats[0] as Seat, { type: 'nextRound' });
    await playRound(seats, first.playerId);
    await after.shutdown();

    const game = onlyGame(before.history.games);
    expect(game).toMatchObject({
      startedAt: 2_000_000,
      endedAt: 3_000_000,
      endReason: 'scoreLimit',
    });
    expect(game.rounds.map((r) => [r.number, r.winnerIds])).toEqual([
      [1, [first.playerId]],
      [2, [second.playerId]],
      [3, [first.playerId]],
    ]);
  });
});
