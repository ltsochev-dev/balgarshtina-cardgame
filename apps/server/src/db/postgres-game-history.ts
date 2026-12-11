import type { CardId, PlayerId } from '@balgarshtina/protocol';
import type { FinishedGame, FinishedGameRound, GameHistoryStore } from '../rooms';
import type { Database } from './client';
import { gamePlayers, games, plays, rounds } from './schema';

/** Game card ids are the `cards.id` of the catalog, as strings. */
export function databaseCardId(id: CardId): number {
  const parsed = Number(id);
  if (!/^\d+$/.test(id) || !Number.isSafeInteger(parsed) || parsed < 1) {
    throw new Error(`Card id ${id} is not a cards.id`);
  }
  return parsed;
}

function rowId<K>(ids: Map<K, number>, key: K): number {
  const id = ids.get(key);
  if (id === undefined) throw new Error(`${String(key)} has no saved row in this game`);
  return id;
}

function optionalRowId<K>(ids: Map<K, number>, key: K | undefined): number | null {
  return key === undefined ? null : rowId(ids, key);
}

/** `rounds.winner_id` is the judge's pick, so it is set in judge mode only; a round's winners are its plays with `won`. */
function judgedWinner(round: FinishedGameRound): PlayerId | undefined {
  return round.mode === 'judge' ? round.winnerIds[0] : undefined;
}

/** Writes a finished game, its players, rounds and plays in one transaction. */
export class PostgresGameHistory implements GameHistoryStore {
  constructor(private readonly db: Database) {}

  async saveGame(game: FinishedGame): Promise<void> {
    await this.db.transaction(async (tx) => {
      const [saved] = await tx
        .insert(games)
        .values({
          roomCode: game.roomCode,
          locale: game.locale,
          settings: game.settings,
          endReason: game.endReason,
          startedAt: new Date(game.startedAt),
          endedAt: new Date(game.endedAt),
        })
        .returning({ id: games.id });
      if (!saved) throw new Error('Inserting the game returned no id');
      const gameId = saved.id;

      const playerRows =
        game.players.length === 0
          ? []
          : await tx
              .insert(gamePlayers)
              .values(game.players.map((player) => ({ gameId, ...player })))
              .returning({ id: gamePlayers.id, playerId: gamePlayers.playerId });
      const playerIds = new Map(playerRows.map((row) => [row.playerId, row.id]));
      if (game.rounds.length === 0) return;

      const roundRows = await tx
        .insert(rounds)
        .values(
          game.rounds.map((round) => ({
            gameId,
            number: round.number,
            mode: round.mode,
            judgeId: optionalRowId(playerIds, round.judgeId ?? undefined),
            promptCardId: databaseCardId(round.promptId),
            winnerId: optionalRowId(playerIds, judgedWinner(round)),
          })),
        )
        .returning({ id: rounds.id, number: rounds.number });
      const roundIds = new Map(roundRows.map((row) => [row.number, row.id]));

      const playRows = game.rounds.flatMap((round) =>
        round.plays.map((play) => ({
          roundId: rowId(roundIds, round.number),
          gamePlayerId: rowId(playerIds, play.playerId),
          cardIds: play.cardIds.map(databaseCardId),
          won: play.won,
          votes: play.votes,
        })),
      );
      if (playRows.length > 0) await tx.insert(plays).values(playRows);
    });
  }
}
