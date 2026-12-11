import type { GameEvent, GameOverReason, PlayerId, PromptCard } from '@balgarshtina/protocol';
import { dealHands, discardResponses, drawCards, extraDraw, shuffleSeeded } from './decks';
import { leaderIds, nextJudge } from './players';
import { reactionCounts } from './reactions';
import type { GameState, PlayerState, RoundRecord, RoundState } from './types';

export function currentPrompt(game: GameState, round: RoundState): PromptCard {
  const prompt = game.cards.prompts[round.promptId];
  if (!prompt) throw new Error(`Unknown prompt ${round.promptId}`);
  return prompt;
}

export function endGame(
  game: GameState,
  events: GameEvent[],
  reason: GameOverReason,
  winnerIds: PlayerId[] = leaderIds(game),
): void {
  game.phase = 'gameOver';
  game.gameOver = { reason, winnerIds };
  events.push({ type: 'gameOver', reason, winnerIds });
}

export function startRound(
  game: GameState,
  events: GameEvent[],
  judge: PlayerState | undefined = nextJudge(game),
): void {
  const promptId = game.promptDeck.shift();
  if (promptId === undefined || !judge) {
    endGame(game, events, 'promptsExhausted');
    return;
  }
  if (!game.seenPromptIds.includes(promptId)) game.seenPromptIds.push(promptId);
  game.lastJudgeSeat = judge.seat;
  game.roundsPlayed += 1;
  game.round = {
    number: game.roundsPlayed,
    judgeId: judge.id,
    promptId,
    expectedPlayerIds: [],
    submissions: [],
    winner: null,
    swappedPlayerIds: [],
    reactions: {},
  };
  const prompt = currentPrompt(game, game.round);
  dealHands(game);
  const answering = game.players.filter((player) => player.id !== judge.id);
  // Top up to handSize + extra rather than adding extra on top, so skipped rounds cannot grow hands without bound.
  const answeringHandSize = game.settings.handSize + extraDraw(prompt, game.settings);
  for (const player of answering) drawCards(game, player, answeringHandSize - player.hand.length);
  game.round.expectedPlayerIds = answering
    .filter((player) => player.hand.length >= prompt.pick)
    .map((player) => player.id);
  game.phase = 'submitting';
  advanceIfAllSubmitted(game, events);
}

function roundRecord(round: RoundState): RoundRecord {
  return {
    number: round.number,
    judgeId: round.judgeId,
    promptId: round.promptId,
    plays: round.submissions.map(({ id, playerId, cardIds }) => ({
      playerId,
      cardIds: [...cardIds],
      reactions: reactionCounts(round, id),
    })),
    winnerId: round.winner?.playerId ?? null,
    swaps: [...round.swappedPlayerIds],
  };
}

export function recordRound(game: GameState, round: RoundState): void {
  game.log.rounds.push(roundRecord(round));
}

/** A won round is recorded at the pick, but players may still react to it in roundResult. */
export function rerecordRound(game: GameState, round: RoundState): void {
  const index = game.log.rounds.findLastIndex((record) => record.number === round.number);
  if (index >= 0) game.log.rounds[index] = roundRecord(round);
}

/** A won round was recorded at the pick; any other round is recorded here, as it is thrown away. */
export function clearRound(game: GameState): void {
  const round = game.round;
  if (!round) return;
  if (!round.winner) recordRound(game, round);
  game.promptDiscard.push(round.promptId);
  for (const submission of round.submissions) discardResponses(game, submission.cardIds);
  game.round = null;
}

export function skipRound(game: GameState, events: GameEvent[]): void {
  clearRound(game);
  events.push({ type: 'roundSkipped' });
  startRound(game, events);
}

function beginJudging(game: GameState, round: RoundState): void {
  // Ids are assigned only after the shuffle: ids given at submit time would reveal the submit order, and with it the owners.
  round.submissions = shuffleSeeded(game, round.submissions).map((submission) => ({
    ...submission,
    id: `s${game.nextSubmissionSeq++}`,
  }));
  game.phase = 'judging';
}

export function advanceIfAllSubmitted(game: GameState, events: GameEvent[]): void {
  const round = game.round;
  if (game.phase !== 'submitting' || !round) return;
  const submitted = new Set(round.submissions.map((submission) => submission.playerId));
  if (!round.expectedPlayerIds.every((id) => submitted.has(id))) return;
  if (round.submissions.length === 0) skipRound(game, events);
  else beginJudging(game, round);
}
