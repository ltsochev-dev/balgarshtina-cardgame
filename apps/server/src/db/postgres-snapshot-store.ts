import { emptyGameLog, type GameState } from '@balgarshtina/game-core';
import type { RoomCode } from '@balgarshtina/protocol';
import { eq, sql } from 'drizzle-orm';
import type { RoomSnapshot, SnapshotStore } from '../rooms';
import type { Database } from './client';
import { roomSnapshots } from './schema';

export class PostgresSnapshotStore implements SnapshotStore {
  constructor(private readonly db: Database) {}

  async save(snapshot: RoomSnapshot): Promise<void> {
    const state = { game: snapshot.game, tokenHashes: snapshot.tokenHashes };
    await this.db
      .insert(roomSnapshots)
      .values({ code: snapshot.code, state, version: snapshot.version })
      .onConflictDoUpdate({
        target: roomSnapshots.code,
        set: { state, version: snapshot.version, updatedAt: sql`now()` },
      });
  }

  async remove(code: RoomCode): Promise<void> {
    await this.db.delete(roomSnapshots).where(eq(roomSnapshots.code, code));
  }

  async loadAll(): Promise<RoomSnapshot[]> {
    const rows = await this.db.select().from(roomSnapshots);
    return rows.map((row) => ({
      code: row.code,
      version: row.version,
      game: withRetiredResponses(withGameLog(row.state.game)),
      tokenHashes: row.state.tokenHashes,
    }));
  }
}

/** Snapshots written before game history have no log; their game is not saved when it ends. */
function withGameLog(game: GameState): GameState {
  const stored: Partial<GameState> = game;
  return stored.log ? game : { ...game, log: emptyGameLog() };
}

/** Snapshots written before live card refreshes have no retired cards. */
function withRetiredResponses(game: GameState): GameState {
  const stored: Partial<GameState> = game;
  return stored.retiredResponseIds ? game : { ...game, retiredResponseIds: [] };
}
