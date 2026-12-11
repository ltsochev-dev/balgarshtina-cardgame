import type { GameState } from '@balgarshtina/game-core';
import type {
  CardId,
  CardPool,
  GameMode,
  GameOverReason,
  Locale,
  PlayerId,
  RoomCode,
  Settings,
} from '@balgarshtina/protocol';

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

export interface FinishedGamePlayer {
  playerId: PlayerId;
  nickname: string;
  score: number;
  isWinner: boolean;
  leftEarly: boolean;
}

/** `votes` is null in judge mode. */
export interface FinishedGamePlay {
  playerId: PlayerId;
  cardIds: CardId[];
  won: boolean;
  votes: number | null;
}

/** `judgeId` is null in vote mode; `winnerIds` is empty for a skipped round, and holds every tied winner of a vote. */
export interface FinishedGameRound {
  number: number;
  mode: GameMode;
  judgeId: PlayerId | null;
  promptId: CardId;
  winnerIds: PlayerId[];
  plays: FinishedGamePlay[];
}

/** One game that reached gameOver, as game history stores it. */
export interface FinishedGame {
  roomCode: RoomCode;
  locale: Locale;
  settings: Settings;
  endReason: GameOverReason;
  startedAt: number;
  endedAt: number;
  players: FinishedGamePlayer[];
  rounds: FinishedGameRound[];
}

export interface GameHistoryStore {
  saveGame(game: FinishedGame): Promise<void>;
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
  history: GameHistoryStore;
  log: RoomLogger;
  now: () => number;
  newSeed: () => number;
  newPlayerId: () => PlayerId;
  newPlayerToken: () => string;
}
