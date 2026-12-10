import type { RoomLogger, RoomSnapshot, SnapshotStore } from './ports';

/**
 * Writes a room's snapshots one at a time, so an older snapshot can never land after a newer one.
 * While a write is in flight, only the newest pending snapshot is kept.
 */
export class SnapshotWriter {
  private pending: RoomSnapshot | null = null;
  private draining: Promise<void> | null = null;

  constructor(
    private readonly store: SnapshotStore,
    private readonly log: RoomLogger,
  ) {}

  write(snapshot: RoomSnapshot): void {
    this.pending = snapshot;
    this.draining ??= this.drain();
  }

  async flush(): Promise<void> {
    await this.draining;
  }

  private async drain(): Promise<void> {
    while (this.pending) {
      const snapshot = this.pending;
      this.pending = null;
      try {
        await this.store.save(snapshot);
      } catch (err) {
        this.log.error({ err, room: snapshot.code }, 'Saving the room snapshot failed');
      }
    }
    this.draining = null;
  }
}
