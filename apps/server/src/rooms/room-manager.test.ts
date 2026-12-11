import { roomCodeSchema, WS_CLOSE } from '@balgarshtina/protocol';
import { describe, expect, it } from 'vitest';
import { RoomManager } from './room-manager';
import { FakeSocket, GatedSnapshotStore, harness, settle } from './test-support';

describe('RoomManager', () => {
  it('creates a room with a valid code whose host can connect', async () => {
    const { manager } = harness();
    const created = manager.create({ nickname: 'Иван', locale: 'en' });
    expect(roomCodeSchema.safeParse(created.code).success).toBe(true);
    expect(manager.info(created.code)).toEqual({
      exists: true,
      phase: 'lobby',
      playerCount: 1,
      maxPlayers: 10,
      locale: 'en',
    });
    const socket = new FakeSocket();
    const connection = await manager.get(created.code)?.connect(created.playerToken, socket);
    expect(connection?.playerId).toBe(created.playerId);
  });

  it('saves a new room right away', async () => {
    const { manager, store } = harness();
    const { code } = manager.create({ nickname: 'Иван', locale: 'bg' });
    await settle();
    expect(store.snapshots.get(code)?.game.players).toHaveLength(1);
  });

  it('retries when a code is already taken', () => {
    const codes = ['AAAA', 'AAAA', 'BBBB'];
    const { manager } = harness({ newRoomCode: () => codes.shift() ?? 'ZZZZ' });
    expect(manager.create({ nickname: 'А', locale: 'bg' }).code).toBe('AAAA');
    expect(manager.create({ nickname: 'Б', locale: 'bg' }).code).toBe('BBBB');
  });

  it('reports a missing room', async () => {
    const { manager } = harness();
    expect(manager.info('QQQQ')).toEqual({ exists: false });
    expect(await manager.join('QQQQ', 'Иван')).toEqual({ ok: false, error: 'ROOM_NOT_FOUND' });
  });

  it('joins through the room', async () => {
    const { manager } = harness();
    const { code } = manager.create({ nickname: 'Иван', locale: 'bg' });
    const joined = await manager.join(code, 'Мария');
    expect(joined.ok).toBe(true);
    expect(manager.info(code)).toMatchObject({ playerCount: 2 });
  });

  it('closes rooms nobody has been connected to for the idle timeout', async () => {
    const { manager, clock, store } = harness({ idleTimeoutMs: 1000 });
    const idle = manager.create({ nickname: 'Иван', locale: 'bg' });
    const busy = manager.create({ nickname: 'Мария', locale: 'bg' });
    const socket = new FakeSocket();
    await manager.get(busy.code)?.connect(busy.playerToken, socket);

    clock.now += 999;
    expect(await manager.sweepIdle()).toEqual([]);
    clock.now += 1;
    expect(await manager.sweepIdle()).toEqual([idle.code]);
    expect(manager.get(idle.code)).toBeUndefined();
    expect(manager.get(busy.code)).toBeDefined();
    expect(store.snapshots.has(idle.code)).toBe(false);
  });

  it('counts idle time from the last disconnect', async () => {
    const { manager, clock } = harness({ idleTimeoutMs: 1000 });
    const { code, playerToken } = manager.create({ nickname: 'Иван', locale: 'bg' });
    const connection = await manager.get(code)?.connect(playerToken, new FakeSocket());
    clock.now += 5000;
    expect(await manager.sweepIdle()).toEqual([]);
    await connection?.disconnect();
    clock.now += 999;
    expect(await manager.sweepIdle()).toEqual([]);
    clock.now += 1;
    expect(await manager.sweepIdle()).toEqual([code]);
  });

  it('closes a room at once when its last player has left', async () => {
    const { manager } = harness();
    const { code, playerToken } = manager.create({ nickname: 'Иван', locale: 'bg' });
    const connection = await manager.get(code)?.connect(playerToken, new FakeSocket());
    await connection?.receive(JSON.stringify({ t: 'action', id: 'a', action: { type: 'leave' } }));
    expect(await manager.sweepIdle()).toEqual([code]);
  });

  it('closes a room on request', async () => {
    const { manager } = harness();
    const { code, playerToken } = manager.create({ nickname: 'Иван', locale: 'bg' });
    const socket = new FakeSocket();
    await manager.get(code)?.connect(playerToken, socket);
    expect(await manager.closeRoom(code)).toBe(true);
    expect(socket.closedWith?.code).toBe(WS_CLOSE.ROOM_CLOSED);
    expect(await manager.closeRoom(code)).toBe(false);
  });

  it('lists rooms with their players for the admin', async () => {
    const { manager, clock } = harness();
    const { code, playerToken, playerId } = manager.create({ nickname: 'Иван', locale: 'bg' });
    await manager.join(code, 'Мария');
    await manager.get(code)?.connect(playerToken, new FakeSocket());
    clock.now += 500;
    expect(manager.list()).toEqual([
      {
        code,
        phase: 'lobby',
        locale: 'bg',
        players: [
          { id: playerId, nickname: 'Иван', score: 0, online: true, isHost: true },
          { id: expect.any(String), nickname: 'Мария', score: 0, online: false, isHost: false },
        ],
        connectedCount: 1,
        watcherCount: 0,
        idleForMs: 0,
      },
    ]);
  });

  it('kicks any player, the host included, on an admin request', async () => {
    const { manager } = harness();
    const { code, playerToken, playerId } = manager.create({ nickname: 'Иван', locale: 'bg' });
    const joined = await manager.join(code, 'Мария');
    const socket = new FakeSocket();
    await manager.get(code)?.connect(playerToken, socket);
    expect(await manager.kick(code, playerId)).toBe(true);
    expect(socket.closedWith?.code).toBe(WS_CLOSE.KICKED);
    const [room] = manager.list();
    expect(room?.players).toEqual([expect.objectContaining({ nickname: 'Мария', isHost: true })]);
    expect(joined.ok && (await manager.kick('QQQQ', joined.playerId))).toBe(false);
    expect(await manager.kick(code, playerId)).toBe(false);
  });

  it('hands new cards to running games and leaves lobbies alone', async () => {
    const { manager, cards } = harness();
    const running = manager.create({ nickname: 'Иван', locale: 'bg' });
    await manager.join(running.code, 'Мария');
    await manager.join(running.code, 'Петър');
    manager.create({ nickname: 'Гошо', locale: 'bg' });
    const socket = new FakeSocket();
    const connection = await manager.get(running.code)?.connect(running.playerToken, socket);
    await connection?.receive(
      JSON.stringify({ t: 'action', id: 'r1', action: { type: 'startGame' } }),
    );
    const before = socket.last('state');
    const hand = before.view.hand;
    const edited = hand[0];
    if (!edited) throw new Error('Empty hand');
    cards.pool = {
      prompts: cards.pool.prompts,
      responses: cards.pool.responses.map((card) =>
        card.id === edited.id ? { ...card, text: 'Нов текст' } : card,
      ),
    };

    expect(await manager.refreshCards()).toBe(1);

    const after = socket.last('state');
    expect(after.version).toBe(before.version + 1);
    expect(after.view.hand[0]).toEqual({ id: edited.id, text: 'Нов текст' });
  });

  it('restores saved rooms with everyone offline and the same tokens', async () => {
    const first = harness();
    const { code, playerToken } = first.manager.create({ nickname: 'Иван', locale: 'bg' });
    const before = new FakeSocket();
    await first.manager.get(code)?.connect(playerToken, before);
    await first.manager.shutdown();
    const savedVersion = first.store.snapshots.get(code)?.version ?? 0;

    const second = new RoomManager({
      store: first.store,
      history: first.history,
      cards: first.cards,
      log: first.log,
    });
    expect(await second.restore()).toBe(1);
    const room = second.get(code);
    expect(room?.snapshot().game.players[0]?.online).toBe(false);

    const after = new FakeSocket();
    await room?.connect(playerToken, after);
    const state = after.last('state');
    expect(state.version).toBeGreaterThan(savedVersion);
    expect(state.view.players[0]?.online).toBe(true);
  });

  it('gives settings missing from an older snapshot their defaults', async () => {
    const first = harness();
    const { code } = first.manager.create({ nickname: 'Иван', locale: 'bg' });
    await first.manager.shutdown();
    const saved = first.store.snapshots.get(code);
    if (!saved) throw new Error('No snapshot');
    const { firstJudge: _, ...olderSettings } = saved.game.settings;
    first.store.snapshots.set(code, {
      ...saved,
      game: { ...saved.game, settings: olderSettings as typeof saved.game.settings },
    });

    const second = new RoomManager({
      store: first.store,
      history: first.history,
      cards: first.cards,
      log: first.log,
    });
    await second.restore();
    expect(second.get(code)?.snapshot().game.settings.firstJudge).toEqual({ kind: 'host' });
  });

  it('waits for pending saves on shutdown', async () => {
    const store = new GatedSnapshotStore();
    const { manager } = harness({ store });
    const { code } = manager.create({ nickname: 'Иван', locale: 'bg' });
    let done = false;
    const shutdown = manager.shutdown().then(() => {
      done = true;
    });
    await settle();
    expect(done).toBe(false);
    store.releaseAll();
    await shutdown;
    expect(store.snapshots.has(code)).toBe(true);
  });
});
