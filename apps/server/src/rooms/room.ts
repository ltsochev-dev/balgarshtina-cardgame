import {
  type Actor,
  apply,
  byAdmin,
  byPlayer,
  createGame,
  type GameAction,
  type GameState,
  publicView,
  viewFor,
} from '@balgarshtina/game-core';
import {
  type ClientAction,
  DEFAULT_SETTINGS,
  ERROR_MESSAGE_MAX_LENGTH,
  type ErrorCode,
  encodeServerMessage,
  type GameEvent,
  type Locale,
  MAX_WATCHERS,
  PHRASE_COOLDOWN_MS,
  type Phase,
  type PlayerId,
  parseClientMessage,
  type QuickPhrase,
  type RequestId,
  type RoomCode,
  type RoomInfoResponse,
  type ServerMessage,
  WS_CLOSE,
  type WsCloseCode,
} from '@balgarshtina/protocol';
import { finishedGame } from './finished-game';
import { GameHistoryWriter } from './history-writer';
import type { RoomContext, RoomSnapshot, RoomSocket } from './ports';
import { hashPlayerToken } from './random';
import { SnapshotWriter } from './snapshot-writer';

export type JoinResult =
  | { ok: true; playerId: PlayerId; playerToken: string }
  | { ok: false; error: ErrorCode };

export interface RoomSummary {
  code: RoomCode;
  phase: Phase;
  locale: Locale;
  players: { id: PlayerId; nickname: string; score: number; online: boolean; isHost: boolean }[];
  connectedCount: number;
  watcherCount: number;
  idleForMs: number;
}

export interface CreatedRoom {
  room: Room;
  playerId: PlayerId;
  playerToken: string;
}

export interface WatcherConnection {
  receive(raw: string): Promise<void>;
  disconnect(): Promise<void>;
}

export interface Connection extends WatcherConnection {
  readonly playerId: PlayerId;
}

const REACTIONS_PER_SECOND = 10;

const CLOSE_REASONS: Record<WsCloseCode, string> = {
  [WS_CLOSE.REPLACED]: 'replaced',
  [WS_CLOSE.UNAUTHORIZED]: 'unauthorized',
  [WS_CLOSE.ROOM_NOT_FOUND]: 'room not found',
  [WS_CLOSE.KICKED]: 'kicked',
  [WS_CLOSE.LEFT]: 'left',
  [WS_CLOSE.ROOM_CLOSED]: 'room closed',
  [WS_CLOSE.TOO_MANY_WATCHERS]: 'too many watchers',
};

export class Room {
  private readonly sockets = new Map<PlayerId, RoomSocket>();
  /** Watchers live only here, never in the game or the snapshot: after a restart the TV reconnects. */
  private readonly watchers = new Set<RoomSocket>();
  private readonly tokenHashes: Map<string, PlayerId>;
  private readonly recentReactions = new Map<PlayerId, number[]>();
  private readonly lastPhraseAt = new Map<PlayerId, number>();
  private readonly writer: SnapshotWriter;
  private readonly historyWriter: GameHistoryWriter;
  private queue: Promise<unknown> = Promise.resolve();
  private closed = false;
  private idleSince: number | null;

  private constructor(
    readonly code: RoomCode,
    private game: GameState,
    private version: number,
    tokenHashes: Record<string, PlayerId>,
    private readonly ctx: RoomContext,
  ) {
    this.tokenHashes = new Map(Object.entries(tokenHashes));
    this.writer = new SnapshotWriter(ctx.store, ctx.log);
    this.historyWriter = new GameHistoryWriter(ctx.history, ctx.log);
    this.idleSince = ctx.now();
  }

  static create(
    code: RoomCode,
    host: { nickname: string; locale: Locale },
    ctx: RoomContext,
  ): CreatedRoom {
    const playerId = ctx.newPlayerId();
    const playerToken = ctx.newPlayerToken();
    const game = createGame({
      hostId: playerId,
      nickname: host.nickname,
      settings: { ...DEFAULT_SETTINGS, locale: host.locale },
    });
    const room = new Room(code, game, 0, { [hashPlayerToken(playerToken)]: playerId }, ctx);
    room.writer.write(room.snapshot());
    return { room, playerId, playerToken };
  }

  /**
   * Nobody is connected after a restart, so every player starts offline.
   * Settings added after the snapshot was written take their defaults.
   */
  static restore(snapshot: RoomSnapshot, ctx: RoomContext): Room {
    const game = { ...snapshot.game, settings: { ...DEFAULT_SETTINGS, ...snapshot.game.settings } };
    const room = new Room(snapshot.code, game, snapshot.version, snapshot.tokenHashes, ctx);
    for (const player of game.players) {
      if (!player.online) continue;
      const result = apply(room.game, { type: 'playerDisconnected', by: byPlayer(player.id) });
      if (result.ok) {
        room.game = result.state;
        room.version++;
      }
    }
    return room;
  }

  get info(): Extract<RoomInfoResponse, { exists: true }> {
    return {
      exists: true,
      phase: this.game.phase,
      playerCount: this.game.players.length,
      maxPlayers: this.game.settings.maxPlayers,
      locale: this.game.settings.locale,
    };
  }

  get isEmpty(): boolean {
    return this.game.players.length === 0;
  }

  get connectedCount(): number {
    return this.sockets.size;
  }

  get watcherCount(): number {
    return this.watchers.size;
  }

  idleFor(now: number): number {
    return this.idleSince === null ? 0 : now - this.idleSince;
  }

  snapshot(): RoomSnapshot {
    return {
      code: this.code,
      version: this.version,
      game: this.game,
      tokenHashes: Object.fromEntries(this.tokenHashes),
    };
  }

  summary(now: number): RoomSummary {
    return {
      code: this.code,
      phase: this.game.phase,
      locale: this.game.settings.locale,
      players: this.game.players.map((player) => ({
        id: player.id,
        nickname: player.nickname,
        score: player.score,
        online: player.online,
        isHost: player.id === this.game.hostId,
      })),
      connectedCount: this.sockets.size,
      watcherCount: this.watchers.size,
      idleForMs: this.idleFor(now),
    };
  }

  /** Kicks a player on an admin's behalf; false when the room is closed or the player is gone. */
  kickByAdmin(playerId: PlayerId): Promise<boolean> {
    return this.enqueue(() => {
      if (this.closed) return false;
      const result = this.applyBy(byAdmin, { type: 'kick', playerId });
      if (!result.ok) return false;
      this.commit(result.state, result.events);
      return true;
    });
  }

  /** Gives a running game the catalog's current cards; false when there is no game to refresh. */
  refreshCards(): Promise<boolean> {
    return this.enqueue(() => {
      if (this.closed || this.game.phase === 'lobby' || this.game.phase === 'gameOver')
        return false;
      const pool = this.ctx.cards.poolFor(this.game.settings);
      const result = this.applyBy(byAdmin, { type: 'refreshCards', pool });
      if (!result.ok) return false;
      this.commit(result.state, result.events);
      return true;
    });
  }

  join(nickname: string): Promise<JoinResult> {
    return this.enqueue((): JoinResult => {
      if (this.closed) return { ok: false, error: 'ROOM_NOT_FOUND' };
      const playerId = this.ctx.newPlayerId();
      const result = this.applyAs(playerId, { type: 'playerJoined', nickname });
      if (!result.ok) return { ok: false, error: result.error };
      const playerToken = this.ctx.newPlayerToken();
      this.tokenHashes.set(hashPlayerToken(playerToken), playerId);
      this.commit(result.state, result.events);
      return { ok: true, playerId, playerToken };
    });
  }

  /**
   * Hands the socket to the room. When the token or the room is no longer valid, the room closes
   * the socket with the matching close code and returns null.
   */
  connect(token: string, socket: RoomSocket): Promise<Connection | null> {
    return this.enqueue((): Connection | null => {
      if (this.closed) {
        closeSocket(socket, WS_CLOSE.ROOM_CLOSED);
        return null;
      }
      const playerId = this.tokenHashes.get(hashPlayerToken(token));
      if (playerId === undefined || !this.hasPlayer(playerId)) {
        closeSocket(socket, WS_CLOSE.UNAUTHORIZED);
        return null;
      }
      const previous = this.sockets.get(playerId);
      if (previous) closeSocket(previous, WS_CLOSE.REPLACED);
      this.sockets.set(playerId, socket);
      this.idleSince = null;
      this.applyAndCommit(playerId, { type: 'playerConnected' });
      this.send(playerId, { t: 'watchers', count: this.watchers.size });
      return {
        playerId,
        receive: (raw) => this.receive(playerId, socket, raw),
        disconnect: () => this.disconnect(playerId, socket),
      };
    });
  }

  /**
   * Adds a watcher (the TV view): no token and no seat, it gets the public view after every change
   * and the room's events, and can send nothing. A watcher doesn't keep the room from going idle.
   */
  watch(socket: RoomSocket): Promise<WatcherConnection | null> {
    return this.enqueue((): WatcherConnection | null => {
      if (this.closed) {
        closeSocket(socket, WS_CLOSE.ROOM_CLOSED);
        return null;
      }
      if (this.watchers.size >= MAX_WATCHERS) {
        closeSocket(socket, WS_CLOSE.TOO_MANY_WATCHERS);
        return null;
      }
      this.watchers.add(socket);
      sendRaw(socket, this.encodedPublicState());
      this.broadcast({ t: 'watchers', count: this.watchers.size });
      return {
        receive: (raw) => this.receiveFromWatcher(socket, raw),
        disconnect: () => this.unwatch(socket),
      };
    });
  }

  close(): Promise<void> {
    return this.enqueue(async () => {
      if (this.closed) return;
      this.closed = true;
      for (const socket of this.sockets.values()) closeSocket(socket, WS_CLOSE.ROOM_CLOSED);
      for (const socket of this.watchers) closeSocket(socket, WS_CLOSE.ROOM_CLOSED);
      this.sockets.clear();
      this.watchers.clear();
      await Promise.all([this.writer.flush(), this.historyWriter.flush()]);
      await this.ctx.store.remove(this.code);
    });
  }

  async flush(): Promise<void> {
    await this.enqueue(() => undefined);
    await Promise.all([this.writer.flush(), this.historyWriter.flush()]);
  }

  private receive(playerId: PlayerId, socket: RoomSocket, raw: string): Promise<void> {
    return this.enqueue(() => {
      if (this.sockets.get(playerId) !== socket) return;
      const parsed = parseClientMessage(raw);
      if (!parsed.ok) {
        this.send(playerId, {
          t: 'error',
          ...(parsed.requestId === undefined ? {} : { id: parsed.requestId }),
          code: 'BAD_REQUEST',
          message: parsed.detail.slice(0, ERROR_MESSAGE_MAX_LENGTH),
        });
        return;
      }
      if (parsed.message.t === 'phrase') {
        this.sayPhrase(playerId, parsed.message.id, parsed.message.phraseId);
        return;
      }
      const { id, action } = parsed.message;
      try {
        this.perform(playerId, action, id);
      } catch (err) {
        this.ctx.log.error({ err, room: this.code, action: action.type }, 'Room action failed');
        this.send(playerId, { t: 'error', id, code: 'INTERNAL' });
      }
    });
  }

  private receiveFromWatcher(socket: RoomSocket, raw: string): Promise<void> {
    return this.enqueue(() => {
      if (!this.watchers.has(socket)) return;
      const parsed = parseClientMessage(raw);
      const id = parsed.ok ? parsed.message.id : parsed.requestId;
      const message: ServerMessage = { t: 'error', code: 'NOT_ALLOWED' };
      sendRaw(socket, encodeServerMessage(id === undefined ? message : { ...message, id }));
    });
  }

  private unwatch(socket: RoomSocket): Promise<void> {
    return this.enqueue(() => {
      if (!this.watchers.delete(socket)) return;
      this.broadcast({ t: 'watchers', count: this.watchers.size });
    });
  }

  /** Phrases change nothing in the game, so they skip game-core, the snapshot and the version. */
  private sayPhrase(playerId: PlayerId, requestId: RequestId, phraseId: QuickPhrase): void {
    const now = this.ctx.now();
    const last = this.lastPhraseAt.get(playerId);
    if (last !== undefined && now - last < PHRASE_COOLDOWN_MS) {
      this.send(playerId, { t: 'error', id: requestId, code: 'RATE_LIMITED' });
      return;
    }
    this.lastPhraseAt.set(playerId, now);
    this.send(playerId, { t: 'ack', id: requestId });
    this.broadcast({ t: 'event', event: { type: 'phrase', playerId, phraseId } });
  }

  private disconnect(playerId: PlayerId, socket: RoomSocket): Promise<void> {
    return this.enqueue(() => {
      if (this.sockets.get(playerId) !== socket) return;
      this.sockets.delete(playerId);
      if (this.sockets.size === 0) this.idleSince = this.ctx.now();
      if (this.hasPlayer(playerId)) this.applyAndCommit(playerId, { type: 'playerDisconnected' });
    });
  }

  private perform(playerId: PlayerId, action: ClientAction, requestId: RequestId): void {
    if (action.type === 'react' && this.isReactingTooFast(playerId)) {
      this.send(playerId, { t: 'error', id: requestId, code: 'RATE_LIMITED' });
      return;
    }
    const gameAction: GameAction =
      action.type === 'startGame'
        ? {
            type: 'startGame',
            pool: this.ctx.cards.poolFor(this.game.settings),
            seed: this.ctx.newSeed(),
            startedAt: this.ctx.now(),
          }
        : action;
    const result = this.applyAs(playerId, gameAction);
    if (!result.ok) {
      this.send(playerId, { t: 'error', id: requestId, code: result.error });
      return;
    }
    this.send(playerId, { t: 'ack', id: requestId });
    this.commit(result.state, result.events);
  }

  private isReactingTooFast(playerId: PlayerId): boolean {
    const now = this.ctx.now();
    const recent = (this.recentReactions.get(playerId) ?? []).filter((at) => now - at < 1_000);
    const tooFast = recent.length >= REACTIONS_PER_SECOND;
    if (!tooFast) recent.push(now);
    this.recentReactions.set(playerId, recent);
    return tooFast;
  }

  private applyAs(playerId: PlayerId, action: GameAction) {
    return this.applyBy(byPlayer(playerId), action);
  }

  private applyBy(actor: Actor, action: GameAction) {
    return apply(this.game, { ...action, by: actor });
  }

  private applyAndCommit(playerId: PlayerId, action: GameAction): void {
    const result = this.applyAs(playerId, action);
    if (result.ok) this.commit(result.state, result.events);
  }

  private commit(state: GameState, events: GameEvent[]): void {
    const justEnded = this.game.phase !== 'gameOver' && state.phase === 'gameOver';
    this.game = state;
    if (justEnded) this.saveFinishedGame();
    this.version++;
    this.dropDepartedPlayers(events);
    this.writer.write(this.snapshot());
    for (const playerId of this.sockets.keys()) {
      this.send(playerId, {
        t: 'state',
        version: this.version,
        view: viewFor(this.game, playerId),
      });
    }
    if (this.watchers.size > 0) {
      const data = this.encodedPublicState();
      for (const socket of this.watchers) sendRaw(socket, data);
    }
    for (const event of events) this.broadcast({ t: 'event', event });
  }

  private encodedPublicState(): string {
    return encodeServerMessage({
      t: 'publicState',
      version: this.version,
      view: publicView(this.game),
    });
  }

  private saveFinishedGame(): void {
    const record = finishedGame(this.code, this.game, this.ctx.now());
    if (record) this.historyWriter.save(record);
    else this.ctx.log.info({ room: this.code }, 'Finished game has no log to save');
  }

  private dropDepartedPlayers(events: GameEvent[]): void {
    for (const [hash, playerId] of this.tokenHashes) {
      if (!this.hasPlayer(playerId)) this.tokenHashes.delete(hash);
    }
    for (const playerId of this.recentReactions.keys()) {
      if (!this.hasPlayer(playerId)) this.recentReactions.delete(playerId);
    }
    for (const playerId of this.lastPhraseAt.keys()) {
      if (!this.hasPlayer(playerId)) this.lastPhraseAt.delete(playerId);
    }
    for (const [playerId, socket] of this.sockets) {
      if (this.hasPlayer(playerId)) continue;
      const kicked = events.some((e) => e.type === 'playerKicked' && e.playerId === playerId);
      closeSocket(socket, kicked ? WS_CLOSE.KICKED : WS_CLOSE.LEFT);
      this.sockets.delete(playerId);
    }
    if (this.sockets.size === 0) this.idleSince ??= this.ctx.now();
  }

  private hasPlayer(playerId: PlayerId): boolean {
    return this.game.players.some((player) => player.id === playerId);
  }

  private broadcast(message: ServerMessage): void {
    const data = encodeServerMessage(message);
    for (const socket of this.sockets.values()) sendRaw(socket, data);
    for (const socket of this.watchers) sendRaw(socket, data);
  }

  private send(playerId: PlayerId, message: ServerMessage): void {
    const socket = this.sockets.get(playerId);
    if (socket) sendRaw(socket, encodeServerMessage(message));
  }

  private enqueue<T>(task: () => T | Promise<T>): Promise<T> {
    const run = this.queue.then(task);
    this.queue = run.catch((err: unknown) => {
      this.ctx.log.error({ err, room: this.code }, 'Room task failed');
    });
    return run;
  }
}

function sendRaw(socket: RoomSocket, data: string): void {
  try {
    socket.send(data);
  } catch {
    // A socket that is already closing is cleaned up by its own close handler.
  }
}

function closeSocket(socket: RoomSocket, code: WsCloseCode): void {
  try {
    socket.close(code, CLOSE_REASONS[code]);
  } catch {
    // Same as sendRaw: closing twice is harmless.
  }
}
