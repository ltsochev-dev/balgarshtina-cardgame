import type { FinishedGame, GameHistoryStore, RoomLogger } from './ports';

/** Saves finished games in the background, so the room's queue never waits for the database. */
export class GameHistoryWriter {
  private readonly inFlight = new Set<Promise<void>>();

  constructor(
    private readonly store: GameHistoryStore,
    private readonly log: RoomLogger,
  ) {}

  save(game: FinishedGame): void {
    const saving = this.store
      .saveGame(game)
      .then(() => {
        this.log.info(
          { room: game.roomCode, rounds: game.rounds.length },
          'Finished game saved to history',
        );
      })
      .catch((err: unknown) => {
        this.log.error({ err, room: game.roomCode }, 'Saving the finished game failed');
      })
      .finally(() => this.inFlight.delete(saving));
    this.inFlight.add(saving);
  }

  async flush(): Promise<void> {
    await Promise.all(this.inFlight);
  }
}
