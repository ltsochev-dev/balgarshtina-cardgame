import type {
  AwardKind,
  CardId,
  PlayerId,
  ReactionCounts,
  ReactionKind,
} from '@balgarshtina/protocol';
import type { GameLog, PlayRecord, RoundRecord } from './types';

export const MAX_AWARDS = 4;

export interface EarnedAward {
  kind: AwardKind;
  playerIds: PlayerId[];
  count: number;
}

export interface CardOfTheGameRecord {
  roundNumber: number;
  promptId: CardId;
  playerId: PlayerId;
  cardIds: CardId[];
  reactions: ReactionCounts;
}

export interface GameAwards {
  awards: EarnedAward[];
  cardOfTheGame: CardOfTheGameRecord | null;
}

const MIN_STREAK = 2;

/** 👎 is a reaction but not applause, so it never makes a card "liked". */
export function applause(reactions: ReactionCounts): number {
  return reactions.laugh + reactions.fire + reactions.skull;
}

/** A voted round's winners count like a judge's pick: a tie has several winning plays. */
function winningPlays(round: RoundRecord): PlayRecord[] {
  return round.plays.filter((play) => round.winnerIds.includes(play.playerId));
}

function leaders(tally: Map<PlayerId, number>, minimum: number): Omit<EarnedAward, 'kind'> | null {
  const best = Math.max(0, ...tally.values());
  if (best < minimum) return null;
  const playerIds = [...tally].filter(([, count]) => count === best).map(([id]) => id);
  return { playerIds, count: best };
}

function add(tally: Map<PlayerId, number>, playerId: PlayerId, amount: number): void {
  tally.set(playerId, (tally.get(playerId) ?? 0) + amount);
}

/** Rounds you judged and skipped rounds don't break a run: only a round someone else won while you played does. */
function longestStreaks(rounds: readonly RoundRecord[]): Map<PlayerId, number> {
  const current = new Map<PlayerId, number>();
  const longest = new Map<PlayerId, number>();
  for (const round of rounds) {
    if (round.winnerIds.length === 0) continue;
    for (const play of round.plays) {
      if (!round.winnerIds.includes(play.playerId)) current.set(play.playerId, 0);
    }
    for (const winnerId of round.winnerIds) {
      const run = (current.get(winnerId) ?? 0) + 1;
      current.set(winnerId, run);
      longest.set(winnerId, Math.max(longest.get(winnerId) ?? 0, run));
    }
  }
  return longest;
}

function reactionsReceived(rounds: readonly RoundRecord[], kind: ReactionKind) {
  const tally = new Map<PlayerId, number>();
  for (const round of rounds) {
    for (const play of round.plays) add(tally, play.playerId, play.reactions[kind]);
  }
  return tally;
}

function handSwaps(rounds: readonly RoundRecord[]): Map<PlayerId, number> {
  const tally = new Map<PlayerId, number>();
  for (const round of rounds) for (const playerId of round.swaps) add(tally, playerId, 1);
  return tally;
}

/** A judge's pick counts when it got the least applause of the round and another card got more; judge mode only. */
function picksAgainstTheTable(rounds: readonly RoundRecord[]): Map<PlayerId, number> {
  const tally = new Map<PlayerId, number>();
  for (const round of rounds) {
    const [won] = winningPlays(round);
    if (round.mode !== 'judge' || round.judgeId === null || !won) continue;
    const others = round.plays
      .filter((play) => play !== won)
      .map((play) => applause(play.reactions));
    const wonApplause = applause(won.reactions);
    if (
      others.length > 0 &&
      others.every((other) => other >= wonApplause) &&
      Math.max(...others) > wonApplause
    ) {
      add(tally, round.judgeId, 1);
    }
  }
  return tally;
}

function cardOfTheGame(rounds: readonly RoundRecord[]): CardOfTheGameRecord | null {
  let best: CardOfTheGameRecord | null = null;
  for (const round of rounds) {
    for (const won of winningPlays(round)) {
      if (applause(won.reactions) === 0) continue;
      if (best && applause(best.reactions) >= applause(won.reactions)) continue;
      best = {
        roundNumber: round.number,
        promptId: round.promptId,
        playerId: won.playerId,
        cardIds: [...won.cardIds],
        reactions: { ...won.reactions },
      };
    }
  }
  return best;
}

/** The game-over titles, in the order they are shown; only earned ones, at most MAX_AWARDS. */
export function awardsFor(log: GameLog): GameAwards {
  const rounds = log.rounds;
  const candidates: [AwardKind, Map<PlayerId, number>, number][] = [
    ['streak', longestStreaks(rounds), MIN_STREAK],
    ['laughs', reactionsReceived(rounds, 'laugh'), 1],
    ['fire', reactionsReceived(rounds, 'fire'), 1],
    ['boos', reactionsReceived(rounds, 'down'), 1],
    ['swaps', handSwaps(rounds), 1],
    ['strictJudge', picksAgainstTheTable(rounds), 1],
  ];
  const awards = candidates.flatMap(([kind, tally, minimum]) => {
    const earned = leaders(tally, minimum);
    return earned ? [{ kind, ...earned }] : [];
  });
  return { awards: awards.slice(0, MAX_AWARDS), cardOfTheGame: cardOfTheGame(rounds) };
}
