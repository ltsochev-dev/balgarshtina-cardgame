export const HEARTBEAT_INTERVAL_MS = 25_000;

export interface PingableSocket {
  ping(): void;
  terminate(): void;
  on(event: 'pong' | 'close', listener: () => void): unknown;
}

/**
 * Pings every tracked socket once per interval. A socket that has not answered the previous ping
 * by the next tick is terminated, which fires its close event like any other drop.
 */
export class Heartbeat {
  private readonly alive = new Map<PingableSocket, boolean>();
  private timer: NodeJS.Timeout | null = null;

  constructor(private readonly intervalMs = HEARTBEAT_INTERVAL_MS) {}

  get trackedCount(): number {
    return this.alive.size;
  }

  track(socket: PingableSocket): void {
    this.alive.set(socket, true);
    socket.on('pong', () => {
      if (this.alive.has(socket)) this.alive.set(socket, true);
    });
    socket.on('close', () => {
      this.alive.delete(socket);
    });
  }

  tick(): void {
    for (const [socket, answered] of this.alive) {
      if (!answered) {
        this.alive.delete(socket);
        socket.terminate();
        continue;
      }
      this.alive.set(socket, false);
      try {
        socket.ping();
      } catch {
        // A socket that is still connecting or already closing cannot be pinged; the next tick drops it.
      }
    }
  }

  start(): void {
    if (this.timer) return;
    this.timer = setInterval(() => this.tick(), this.intervalMs);
    this.timer.unref();
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }
}
