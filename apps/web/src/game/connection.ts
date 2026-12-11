import {
  type ClientAction,
  type ClientMessage,
  encodeClientMessage,
  parseServerMessage,
  type QuickPhrase,
  type RequestId,
  type ServerMessage,
  shouldReconnect,
  WS_PATH,
} from '@balgarshtina/protocol';

export type ConnectionStatus = 'connecting' | 'open' | 'reconnecting' | 'closed';

export interface ConnectionListener {
  message(message: ServerMessage): void;
  status(status: ConnectionStatus, closeCode: number | null): void;
}

export interface SocketLike {
  readonly readyState: number;
  onopen: ((event: Event) => void) | null;
  onmessage: ((event: MessageEvent) => void) | null;
  onclose: ((event: CloseEvent) => void) | null;
  send(data: string): void;
  close(code?: number, reason?: string): void;
}

export interface ConnectionDeps {
  createSocket(url: string): SocketLike;
  setTimer(callback: () => void, ms: number): unknown;
  clearTimer(handle: unknown): void;
}

const OPEN = 1;
const CLIENT_GOING_AWAY = 1000;
export const BACKOFF_MS = [300, 1000, 2000, 4000, 8000] as const;

export function backoffDelay(attempt: number): number {
  return BACKOFF_MS[Math.min(attempt, BACKOFF_MS.length - 1)] ?? 8000;
}

export function socketUrl(
  location: Pick<Location, 'protocol' | 'host'>,
  code: string,
  token: string,
) {
  const scheme = location.protocol === 'https:' ? 'wss' : 'ws';
  const query = new URLSearchParams({ room: code, token });
  return `${scheme}://${location.host}${WS_PATH}?${query}`;
}

export function watchSocketUrl(location: Pick<Location, 'protocol' | 'host'>, code: string) {
  const scheme = location.protocol === 'https:' ? 'wss' : 'ws';
  const query = new URLSearchParams({ room: code, watch: '1' });
  return `${scheme}://${location.host}${WS_PATH}?${query}`;
}

const browserDeps: ConnectionDeps = {
  createSocket: (url) => new WebSocket(url),
  setTimer: (callback, ms) => window.setTimeout(callback, ms),
  clearTimer: (handle) => window.clearTimeout(handle as number),
};

/**
 * One player's (or the TV's) socket to one room. The server sends a full snapshot on every connect, so
 * reconnecting is all the recovery there is. It retries with backoff until the server closes
 * with one of the app's own codes (kicked, left, replaced, unknown room or token).
 */
export class RoomConnection {
  private socket: SocketLike | null = null;
  private attempt = 0;
  private retryTimer: unknown = null;
  private disposed = false;
  private nextRequestId = 0;

  constructor(
    private readonly url: string,
    private readonly listener: ConnectionListener,
    private readonly deps: ConnectionDeps = browserDeps,
  ) {}

  connect(): void {
    if (this.disposed || this.socket) return;
    this.clearRetry();
    this.listener.status(this.attempt === 0 ? 'connecting' : 'reconnecting', null);
    const socket = this.deps.createSocket(this.url);
    this.socket = socket;
    socket.onopen = () => {
      if (this.socket !== socket) return;
      this.attempt = 0;
      this.listener.status('open', null);
    };
    socket.onmessage = (event) => {
      if (this.socket !== socket || typeof event.data !== 'string') return;
      const parsed = parseServerMessage(event.data);
      if (parsed.ok) this.listener.message(parsed.message);
    };
    socket.onclose = (event) => {
      if (this.socket !== socket) return;
      this.socket = null;
      if (this.disposed) return;
      if (!shouldReconnect(event.code)) {
        this.listener.status('closed', event.code);
        return;
      }
      this.listener.status('reconnecting', event.code);
      const delay = backoffDelay(this.attempt);
      this.attempt += 1;
      this.retryTimer = this.deps.setTimer(() => {
        this.retryTimer = null;
        this.connect();
      }, delay);
    };
  }

  /** Skips the backoff wait, e.g. when the tab becomes visible or the network comes back. */
  retryNow(): void {
    if (this.disposed || this.socket) return;
    this.connect();
  }

  get isOpen(): boolean {
    return this.socket?.readyState === OPEN;
  }

  send(action: ClientAction): RequestId | null {
    return this.sendMessage((id) => ({ t: 'action', id, action }));
  }

  sendPhrase(phraseId: QuickPhrase): RequestId | null {
    return this.sendMessage((id) => ({ t: 'phrase', id, phraseId }));
  }

  private sendMessage(build: (id: RequestId) => ClientMessage): RequestId | null {
    if (!this.socket || this.socket.readyState !== OPEN) return null;
    this.nextRequestId += 1;
    const id = `a${this.nextRequestId}`;
    this.socket.send(encodeClientMessage(build(id)));
    return id;
  }

  dispose(): void {
    this.disposed = true;
    this.clearRetry();
    const socket = this.socket;
    this.socket = null;
    socket?.close(CLIENT_GOING_AWAY);
  }

  private clearRetry(): void {
    if (this.retryTimer !== null) this.deps.clearTimer(this.retryTimer);
    this.retryTimer = null;
  }
}
