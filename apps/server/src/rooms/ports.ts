import type { GameState } from '@balgarshtina/game-core';
import type { CardPool, PlayerId, RoomCode, Settings } from '@balgarshtina/protocol';

export interface RoomSocket {
  send(data: string): void;
  close(code: number, reason: string): void;
}

export interface RoomSnapshot {
  code: RoomCode;
  version: number;
  game: GameState;
  tokenHashes: Record<string, PlayerId>;
}

export interface SnapshotStore {
  save(snapshot: RoomSnapshot): Promise<void>;
  remove(code: RoomCode): Promise<void>;
  loadAll(): Promise<RoomSnapshot[]>;
}

export type PoolFilter = Pick<Settings, 'locale' | 'packIds' | 'nsfw'>;

export interface CardSource {
  poolFor(filter: PoolFilter): CardPool;
}

export interface RoomLogger {
  info(details: object, message: string): void;
  error(details: object, message: string): void;
}

export interface RoomContext {
  cards: CardSource;
  store: SnapshotStore;
  log: RoomLogger;
  now: () => number;
  newSeed: () => number;
  newPlayerId: () => PlayerId;
  newPlayerToken: () => string;
}
