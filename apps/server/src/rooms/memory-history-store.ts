import type { FinishedGame, GameHistoryStore } from './ports';

export class MemoryGameHistoryStore implements GameHistoryStore {
  readonly games: FinishedGame[] = [];

  async saveGame(game: FinishedGame): Promise<void> {
    this.games.push(structuredClone(game));
  }
}
