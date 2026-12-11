import type {
  CardId,
  GameEvent,
  GameOverReason,
  PlayerId,
  PromptCard,
  ResponseCard,
  SubmissionId,
} from '@balgarshtina/protocol';
import { dealHands, discardResponses, drawCards, extraDraw, shuffleSeeded } from './decks';
import { findPlayer, leaderIds, nextJudge } from './players';
import { reactionCounts } from './reactions';
import type { GameState, PlayerState, RoundRecord, RoundState, Submission } from './types';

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

export function isDecided(round: RoundState): boolean {
  return round.winners.length > 0;
}

export function startRound(
  game: GameState,
  events: GameEvent[],
  chooseJudge: (game: GameState) => PlayerState | undefined = nextJudge,
): void {
  const promptId = game.promptDeck.shift();
  const judge = game.settings.mode === 'judge' ? chooseJudge(game) : null;
  if (promptId === undefined || judge === undefined) {
    endGame(game, events, 'promptsExhausted');
    return;
  }
  if (!game.seenPromptIds.includes(promptId)) game.seenPromptIds.push(promptId);
  if (judge) game.lastJudgeSeat = judge.seat;
  game.roundsPlayed += 1;
  game.round = {
    number: game.roundsPlayed,
    judgeId: judge?.id ?? null,
    promptId,
    expectedPlayerIds: [],
    submissions: [],
    winners: [],
    swappedPlayerIds: [],
    reactions: {},
    voterIds: [],
    votes: {},
  };
  const prompt = currentPrompt(game, game.round);
  dealHands(game);
  const answering = game.players.filter((player) => player.id !== judge?.id);
  // Top up to handSize + extra rather than adding extra on top, so skipped rounds cannot grow hands without bound.
  const answeringHandSize = game.settings.handSize + extraDraw(prompt, game.settings);
  for (const player of answering) drawCards(game, player, answeringHandSize - player.hand.length);
  game.round.expectedPlayerIds = answering
    .filter((player) => player.hand.length >= prompt.pick)
    .map((player) => player.id);
  game.phase = 'submitting';
  advanceIfAllSubmitted(game, events);
}

export function votesFor(round: RoundState, submissionId: SubmissionId | null): PlayerId[] {
  return Object.entries(round.votes)
    .filter(([, choice]) => choice === submissionId)
    .map(([voterId]) => voterId);
}

function roundRecord(game: GameState, round: RoundState): RoundRecord {
  const mode = game.settings.mode;
  return {
    number: round.number,
    mode,
    judgeId: round.judgeId,
    promptId: round.promptId,
    plays: round.submissions.map(({ id, playerId, cardIds }) => ({
      playerId,
      cardIds: [...cardIds],
      reactions: reactionCounts(round, id),
      votes: mode === 'vote' ? votesFor(round, id).length : null,
    })),
    winnerIds: round.winners.map((winner) => winner.playerId),
    swaps: [...round.swappedPlayerIds],
  };
}

export function recordRound(game: GameState, round: RoundState): void {
  game.log.rounds.push(roundRecord(game, round));
}

/** A won round is recorded at the pick, but players may still react to it in roundResult. */
export function rerecordRound(game: GameState, round: RoundState): void {
  const index = game.log.rounds.findLastIndex((record) => record.number === round.number);
  if (index >= 0) game.log.rounds[index] = roundRecord(game, round);
}

/** A won round was recorded at the pick; any other round is recorded here, as it is thrown away. */
export function clearRound(game: GameState): void {
  const round = game.round;
  if (!round) return;
  if (!isDecided(round)) recordRound(game, round);
  game.promptDiscard.push(round.promptId);
  for (const submission of round.submissions) discardResponses(game, submission.cardIds);
  game.round = null;
}

export function skipRound(game: GameState, events: GameEvent[]): void {
  clearRound(game);
  events.push({ type: 'roundSkipped' });
  startRound(game, events);
}

/** With fewer than two submissions nobody has anything to vote for, so the round is skipped. */
export const MIN_VOTING_SUBMISSIONS = 2;

function beginReview(game: GameState, events: GameEvent[], round: RoundState): void {
  // Ids are assigned only after the shuffle: ids given at submit time would reveal the submit order, and with it the owners.
  round.submissions = shuffleSeeded(game, round.submissions).map((submission) => ({
    ...submission,
    id: `s${game.nextSubmissionSeq++}`,
  }));
  if (game.settings.mode === 'judge') {
    game.phase = 'judging';
    return;
  }
  if (round.submissions.length < MIN_VOTING_SUBMISSIONS) {
    skipRound(game, events);
    return;
  }
  for (const submission of round.submissions) submission.revealed = true;
  round.voterIds = round.submissions.map((submission) => submission.playerId);
  game.phase = 'voting';
}

export function advanceIfAllSubmitted(game: GameState, events: GameEvent[]): void {
  const round = game.round;
  if (game.phase !== 'submitting' || !round) return;
  const submitted = new Set(round.submissions.map((submission) => submission.playerId));
  if (!round.expectedPlayerIds.every((id) => submitted.has(id))) return;
  if (round.submissions.length === 0) skipRound(game, events);
  else beginReview(game, events, round);
}

function responseCard(game: GameState, id: CardId): ResponseCard {
  const card = game.cards.responses[id];
  if (!card) throw new Error(`Unknown response card ${id}`);
  return card;
}

/** Each winning owner gets +1; everyone who reaches the score limit in this round wins the game. */
export function decideRound(
  game: GameState,
  events: GameEvent[],
  round: RoundState,
  winning: readonly Submission[],
): void {
  const winners = winning.flatMap((submission) => {
    const player = findPlayer(game, submission.playerId);
    return player && submission.id !== null ? [{ player, submission, id: submission.id }] : [];
  });
  for (const { player } of winners) player.score += 1;
  round.winners = winners.map(({ player, id }) => ({ playerId: player.id, submissionId: id }));
  recordRound(game, round);
  for (const { player, submission, id } of winners) {
    events.push({
      type: 'roundWon',
      playerId: player.id,
      submissionId: id,
      cards: submission.cardIds.map((cardId) => ({ ...responseCard(game, cardId) })),
    });
  }
  const winnerIds = new Set(round.winners.map((winner) => winner.playerId));
  const champions = game.players
    .filter((player) => winnerIds.has(player.id) && player.score >= game.settings.scoreLimit)
    .map((player) => player.id);
  if (champions.length > 0) endGame(game, events, 'scoreLimit', champions);
  else game.phase = 'roundResult';
}

/** Nobody voted (every voter was skipped): no winner, like a skipped round. Ties share the win. */
function decideByVotes(game: GameState, events: GameEvent[], round: RoundState): void {
  const tally = round.submissions.map((submission) => votesFor(round, submission.id).length);
  const most = Math.max(0, ...tally);
  if (most === 0) {
    skipRound(game, events);
    return;
  }
  decideRound(
    game,
    events,
    round,
    round.submissions.filter((_, index) => tally[index] === most),
  );
}

export function advanceIfAllVoted(game: GameState, events: GameEvent[]): void {
  const round = game.round;
  if (game.phase !== 'voting' || !round) return;
  if (round.submissions.length < MIN_VOTING_SUBMISSIONS) {
    skipRound(game, events);
    return;
  }
  if (!round.voterIds.every((id) => Object.hasOwn(round.votes, id))) return;
  decideByVotes(game, events, round);
}
