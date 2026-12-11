import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { RoomSnapshot } from '../rooms';
import { FakeSocket, harness, settle } from '../rooms/test-support';
import { createDatabase } from './client';
import { runMigrations } from './migrate';
import { PostgresSnapshotStore } from './postgres-snapshot-store';
import { roomSnapshots } from './schema';

const databaseUrl =
  process.env.DATABASE_URL ?? 'postgres://balgarshtina:balgarshtina@localhost:5432/balgarshtina';

const database = createDatabase(databaseUrl, () => {});
const store = new PostgresSnapshotStore(database.db);

beforeAll(() => runMigrations(database.db));
afterAll(() => database.close());

async function newSnapshot(): Promise<RoomSnapshot> {
  const { manager, store: memory } = harness();
  const { code } = manager.create({ nickname: 'Иван', locale: 'bg' });
  await settle();
  const snapshot = memory.snapshots.get(code);
  if (!snapshot) throw new Error('The room was not saved');
  return snapshot;
}

async function storedRow(code: string) {
  const [row] = await database.db.select().from(roomSnapshots).where(eq(roomSnapshots.code, code));
  return row;
}

describe('PostgresSnapshotStore', () => {
  it('saves a snapshot as one row and loads it back unchanged', async () => {
    const snapshot = await newSnapshot();
    try {
      await store.save(snapshot);
      const row = await storedRow(snapshot.code);
      expect(row?.version).toBe(snapshot.version);
      expect(row?.state).toEqual({ game: snapshot.game, tokenHashes: snapshot.tokenHashes });

      const loaded = await store.loadAll();
      expect(loaded.find((s) => s.code === snapshot.code)).toEqual(snapshot);
    } finally {
      await store.remove(snapshot.code);
    }
  });

  it('loads a snapshot from before live card refreshes with no retired cards', async () => {
    const snapshot = await newSnapshot();
    try {
      const { retiredResponseIds: _, ...oldGame } = snapshot.game;
      await database.db.insert(roomSnapshots).values({
        code: snapshot.code,
        version: snapshot.version,
        state: { game: oldGame as RoomSnapshot['game'], tokenHashes: snapshot.tokenHashes },
      });

      const loaded = await store.loadAll();
      expect(loaded.find((s) => s.code === snapshot.code)?.game.retiredResponseIds).toEqual([]);
    } finally {
      await store.remove(snapshot.code);
    }
  });

  it('loads a snapshot from before hand swaps and reactions with none of either', async () => {
    const snapshot = await newSnapshot();
    try {
      const round = {
        number: 1,
        judgeId: 'p0',
        promptId: 'q1',
        expectedPlayerIds: [],
        submissions: [],
        winner: null,
      };
      const record = {
        number: 1,
        judgeId: 'p0',
        promptId: 'q1',
        plays: [{ playerId: 'p1', cardIds: ['r1'] }],
        winnerId: null,
      };
      const oldGame = {
        ...snapshot.game,
        round,
        log: { ...snapshot.game.log, rounds: [record] },
      } as unknown as RoomSnapshot['game'];
      await database.db.insert(roomSnapshots).values({
        code: snapshot.code,
        version: snapshot.version,
        state: { game: oldGame, tokenHashes: snapshot.tokenHashes },
      });

      const game = (await store.loadAll()).find((s) => s.code === snapshot.code)?.game;
      expect(game?.round).toMatchObject({ swappedPlayerIds: [], reactions: {} });
      expect(game?.log.rounds[0]).toMatchObject({
        swaps: [],
        plays: [{ playerId: 'p1', reactions: { laugh: 0, fire: 0, skull: 0, down: 0 } }],
      });
    } finally {
      await store.remove(snapshot.code);
    }
  });

  it('loads a snapshot from before vote mode as a judge game with winners lists', async () => {
    const snapshot = await newSnapshot();
    try {
      const { mode: _, ...oldSettings } = snapshot.game.settings;
      const round = {
        number: 1,
        judgeId: 'p0',
        promptId: 'q1',
        expectedPlayerIds: [],
        submissions: [],
        winner: { playerId: 'p1', submissionId: 's0' },
        swappedPlayerIds: [],
        reactions: {},
      };
      const records = [
        {
          number: 1,
          judgeId: 'p0',
          promptId: 'q1',
          plays: [{ playerId: 'p1', cardIds: ['r1'], reactions: {} }],
          winnerId: 'p1',
          swaps: [],
        },
        { number: 2, judgeId: 'p1', promptId: 'q2', plays: [], winnerId: null, swaps: [] },
      ];
      const oldGame = {
        ...snapshot.game,
        settings: oldSettings,
        round,
        log: { ...snapshot.game.log, rounds: records },
      } as unknown as RoomSnapshot['game'];
      await database.db.insert(roomSnapshots).values({
        code: snapshot.code,
        version: snapshot.version,
        state: { game: oldGame, tokenHashes: snapshot.tokenHashes },
      });

      const game = (await store.loadAll()).find((s) => s.code === snapshot.code)?.game;
      expect(game?.settings.mode).toBe('judge');
      expect(game?.round).toMatchObject({
        winners: [{ playerId: 'p1', submissionId: 's0' }],
        voterIds: [],
        votes: {},
      });
      expect(game?.round).not.toHaveProperty('winner');
      expect(game?.log.rounds[0]).toMatchObject({
        mode: 'judge',
        winnerIds: ['p1'],
        plays: [{ playerId: 'p1', votes: null }],
      });
      expect(game?.log.rounds[0]).not.toHaveProperty('winnerId');
      expect(game?.log.rounds[1]).toMatchObject({ winnerIds: [] });
    } finally {
      await store.remove(snapshot.code);
    }
  });

  it('overwrites the row on the next save', async () => {
    const snapshot = await newSnapshot();
    try {
      await store.save(snapshot);
      const before = await storedRow(snapshot.code);
      const renamed = structuredClone(snapshot);
      renamed.version += 1;
      const host = renamed.game.players[0];
      if (host) host.nickname = 'Пешо';
      await store.save(renamed);

      const after = await storedRow(snapshot.code);
      expect(after?.version).toBe(snapshot.version + 1);
      expect(after?.state.game.players[0]?.nickname).toBe('Пешо');
      expect(after?.updatedAt.getTime()).toBeGreaterThanOrEqual(before?.updatedAt.getTime() ?? 0);
    } finally {
      await store.remove(snapshot.code);
    }
  });

  it('deletes the row on remove, and ignores a room it never saved', async () => {
    const snapshot = await newSnapshot();
    await store.save(snapshot);
    await store.remove(snapshot.code);
    expect(await storedRow(snapshot.code)).toBeUndefined();
    await expect(store.remove(snapshot.code)).resolves.toBeUndefined();
  });

  it('lets a room and its player tokens survive a restart', async () => {
    const before = harness({ store });
    const created = before.manager.create({ nickname: 'Иван', locale: 'bg' });
    await before.manager.get(created.code)?.connect(created.playerToken, new FakeSocket());
    await before.manager.shutdown();

    const after = harness({ store });
    try {
      await after.manager.restore();
      const socket = new FakeSocket();
      const connection = await after.manager
        .get(created.code)
        ?.connect(created.playerToken, socket);
      expect(connection?.playerId).toBe(created.playerId);
      expect(socket.last('state').view.players[0]?.nickname).toBe('Иван');
    } finally {
      await after.manager.closeRoom(created.code);
      await before.manager.closeRoom(created.code);
    }
  });
});
