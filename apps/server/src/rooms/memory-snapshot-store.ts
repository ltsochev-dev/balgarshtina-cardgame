import type { RoomCode } from '@balgarshtina/protocol';
import type { RoomSnapshot, SnapshotStore } from './ports';

export class MemorySnapshotStore implements SnapshotStore {
  readonly snapshots = new Map<RoomCode, RoomSnapshot>();

  async save(snapshot: RoomSnapshot): Promise<void> {
    this.snapshots.set(snapshot.code, structuredClone(snapshot));
  }

  async remove(code: RoomCode): Promise<void> {
    this.snapshots.delete(code);
  }

  async loadAll(): Promise<RoomSnapshot[]> {
    return [...this.snapshots.values()].map((snapshot) => structuredClone(snapshot));
  }
}
