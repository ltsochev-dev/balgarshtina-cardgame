import type { CardPool, ServerMessage } from '@balgarshtina/protocol';
import { parseServerMessage } from '@balgarshtina/protocol';
import { MemoryGameHistoryStore } from './memory-history-store';
import { MemorySnapshotStore } from './memory-snapshot-store';
import type { CardSource, PoolFilter, RoomLogger, RoomSnapshot, RoomSocket } from './ports';
import { RoomManager, type RoomManagerOptions } from './room-manager';

export function makePool(prompts = 20, responses = 100): CardPool {
  return {
    prompts: Array.from({ length: prompts }, (_, n) => ({
      id: `p${n}`,
      text: `Въпрос ${n}: ___.`,
      pick: 1,
      draw: 0,
    })),
    responses: Array.from({ length: responses }, (_, n) => ({
      id: `r${n}`,
      text: `Отговор ${n}`,
    })),
  };
}

export class FakeCardSource implements CardSource {
  readonly requests: PoolFilter[] = [];
  constructor(private readonly pool: CardPool = makePool()) {}

  poolFor(filter: PoolFilter): CardPool {
    this.requests.push(filter);
    return this.pool;
  }
}

export class FakeLogger implements RoomLogger {
  readonly errors: { details: object; message: string }[] = [];
  info(): void {}
  error(details: object, message: string): void {
    this.errors.push({ details, message });
  }
}

export class FakeSocket implements RoomSocket {
  readonly received: ServerMessage[] = [];
  closedWith: { code: number; reason: string } | null = null;

  send(data: string): void {
    const parsed = parseServerMessage(data);
    if (!parsed.ok) throw new Error(`Server sent an invalid message: ${parsed.detail}`);
    this.received.push(parsed.message);
  }

  close(code: number, reason: string): void {
    this.closedWith ??= { code, reason };
  }

  all<T extends ServerMessage['t']>(t: T): Extract<ServerMessage, { t: T }>[] {
    return this.received.filter((m): m is Extract<ServerMessage, { t: T }> => m.t === t);
  }

  last<T extends ServerMessage['t']>(t: T): Extract<ServerMessage, { t: T }> {
    const found = this.all(t).at(-1);
    if (!found) throw new Error(`No ${t} message received`);
    return found;
  }

  clear(): void {
    this.received.length = 0;
  }
}

/** A store whose saves wait until released, to test ordering and flushing. */
export class GatedSnapshotStore extends MemorySnapshotStore {
  readonly started: RoomSnapshot[] = [];
  private gates: (() => void)[] = [];

  override async save(snapshot: RoomSnapshot): Promise<void> {
    this.started.push(snapshot);
    await new Promise<void>((resolve) => this.gates.push(resolve));
    await super.save(snapshot);
  }

  releaseAll(): void {
    const gates = this.gates;
    this.gates = [];
    for (const release of gates) release();
  }
}

export interface Harness {
  manager: RoomManager;
  store: MemorySnapshotStore;
  history: MemoryGameHistoryStore;
  cards: FakeCardSource;
  log: FakeLogger;
  clock: { now: number };
}

export function harness(options: Partial<RoomManagerOptions> = {}): Harness {
  const store = (options.store as MemorySnapshotStore | undefined) ?? new MemorySnapshotStore();
  const cards = (options.cards as FakeCardSource | undefined) ?? new FakeCardSource();
  const history =
    (options.history as MemoryGameHistoryStore | undefined) ?? new MemoryGameHistoryStore();
  const log = new FakeLogger();
  const clock = { now: 1_000_000 };
  const manager = new RoomManager({
    now: () => clock.now,
    newSeed: () => 42,
    ...options,
    store,
    history,
    cards,
    log,
  });
  return { manager, store, history, cards, log, clock };
}

export async function settle(): Promise<void> {
  for (let i = 0; i < 10; i++) await new Promise<void>((resolve) => setImmediate(resolve));
}
