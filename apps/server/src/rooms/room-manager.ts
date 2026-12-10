import type {
  CreateRoomResponse,
  Locale,
  PlayerId,
  RoomCode,
  RoomInfoResponse,
} from '@balgarshtina/protocol';
import type { CardSource, GameHistoryStore, RoomContext, RoomLogger, SnapshotStore } from './ports';
import { newPlayerId, newPlayerToken, newRoomCode, newSeed } from './random';
import { type JoinResult, Room, type RoomSummary } from './room';

export const ROOM_IDLE_TIMEOUT_MS = 30 * 60 * 1000;
export const ROOM_SWEEP_INTERVAL_MS = 60 * 1000;
const MAX_CODE_ATTEMPTS = 100;

export interface RoomManagerOptions {
  cards: CardSource;
  store: SnapshotStore;
  history: GameHistoryStore;
  log: RoomLogger;
  now?: () => number;
  newRoomCode?: () => RoomCode;
  newSeed?: () => number;
  idleTimeoutMs?: number;
  sweepIntervalMs?: number;
}

export class RoomManager {
  private readonly rooms = new Map<RoomCode, Room>();
  private readonly ctx: RoomContext;
  private readonly newRoomCode: () => RoomCode;
  private readonly idleTimeoutMs: number;
  private readonly sweepIntervalMs: number;
  private sweepTimer: NodeJS.Timeout | null = null;

  constructor(options: RoomManagerOptions) {
    this.ctx = {
      cards: options.cards,
      store: options.store,
      history: options.history,
      log: options.log,
      now: options.now ?? Date.now,
      newSeed: options.newSeed ?? newSeed,
      newPlayerId,
      newPlayerToken,
    };
    this.newRoomCode = options.newRoomCode ?? newRoomCode;
    this.idleTimeoutMs = options.idleTimeoutMs ?? ROOM_IDLE_TIMEOUT_MS;
    this.sweepIntervalMs = options.sweepIntervalMs ?? ROOM_SWEEP_INTERVAL_MS;
  }

  get size(): number {
    return this.rooms.size;
  }

  get(code: RoomCode): Room | undefined {
    return this.rooms.get(code);
  }

  create(host: { nickname: string; locale: Locale }): CreateRoomResponse {
    const code = this.unusedCode();
    const { room, playerId, playerToken } = Room.create(code, host, this.ctx);
    this.rooms.set(code, room);
    this.ctx.log.info({ room: code }, 'Room created');
    return { code, playerId, playerToken };
  }

  async join(code: RoomCode, nickname: string): Promise<JoinResult> {
    const room = this.rooms.get(code);
    if (!room) return { ok: false, error: 'ROOM_NOT_FOUND' };
    return room.join(nickname);
  }

  info(code: RoomCode): RoomInfoResponse {
    return this.rooms.get(code)?.info ?? { exists: false };
  }

  async restore(): Promise<number> {
    const snapshots = await this.ctx.store.loadAll();
    for (const snapshot of snapshots) {
      if (this.rooms.has(snapshot.code)) continue;
      this.rooms.set(snapshot.code, Room.restore(snapshot, this.ctx));
    }
    this.ctx.log.info({ rooms: snapshots.length }, 'Rooms restored');
    return snapshots.length;
  }

  async closeRoom(code: RoomCode): Promise<boolean> {
    const room = this.rooms.get(code);
    if (!room) return false;
    this.rooms.delete(code);
    await room.close();
    this.ctx.log.info({ room: code }, 'Room closed');
    return true;
  }

  list(): RoomSummary[] {
    const now = this.ctx.now();
    return [...this.rooms.values()].map((room) => room.summary(now));
  }

  async kick(code: RoomCode, playerId: PlayerId): Promise<boolean> {
    const room = this.rooms.get(code);
    if (!room) return false;
    const kicked = await room.kickByAdmin(playerId);
    if (kicked) this.ctx.log.info({ room: code, playerId }, 'Player kicked by an admin');
    return kicked;
  }

  /** After the card catalog changed: returns how many running games got the new cards. */
  async refreshCards(): Promise<number> {
    const refreshed = await Promise.all(
      [...this.rooms.values()].map((room) => room.refreshCards()),
    );
    const count = refreshed.filter(Boolean).length;
    this.ctx.log.info({ rooms: count }, 'Cards refreshed in running games');
    return count;
  }

  async sweepIdle(): Promise<RoomCode[]> {
    const now = this.ctx.now();
    const expired = [...this.rooms.entries()]
      .filter(
        ([, room]) =>
          room.connectedCount === 0 && (room.isEmpty || room.idleFor(now) >= this.idleTimeoutMs),
      )
      .map(([code]) => code);
    await Promise.all(expired.map((code) => this.closeRoom(code)));
    return expired;
  }

  start(): void {
    if (this.sweepTimer) return;
    this.sweepTimer = setInterval(() => {
      this.sweepIdle().catch((err: unknown) => {
        this.ctx.log.error({ err }, 'Sweeping idle rooms failed');
      });
    }, this.sweepIntervalMs);
    this.sweepTimer.unref();
  }

  /**
   * Stops the sweep and waits until every room's latest snapshot and finished games are saved; rooms
   * stay restorable.
   */
  async shutdown(): Promise<void> {
    if (this.sweepTimer) clearInterval(this.sweepTimer);
    this.sweepTimer = null;
    await Promise.all([...this.rooms.values()].map((room) => room.flush()));
  }

  private unusedCode(): RoomCode {
    for (let attempt = 0; attempt < MAX_CODE_ATTEMPTS; attempt++) {
      const code = this.newRoomCode();
      if (!this.rooms.has(code)) return code;
    }
    throw new Error('No free room code');
  }
}
