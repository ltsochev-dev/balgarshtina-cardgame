import type {
  AwardedPlayer,
  CardId,
  GameOverView,
  PlayerId,
  PlayerSummary,
  PlayerView,
  ResponseCard,
  RoundView,
  SubmissionView,
} from '@balgarshtina/protocol';
import { awardsFor } from './awards';
import { copySettings } from './game';
import { findPlayer } from './players';
import { reactionsView } from './reactions';
import { currentPrompt, isDecided, votesFor } from './round';
import type { GameOver, GameState, PlayerState, RoundState, Submission } from './types';

function responseCards(game: GameState, cardIds: readonly CardId[]): ResponseCard[] {
  return cardIds.flatMap((id) => {
    const card = game.cards.responses[id];
    return card ? [{ ...card }] : [];
  });
}

function summarize(game: GameState, player: PlayerState): PlayerSummary {
  const round = game.round;
  return {
    id: player.id,
    nickname: player.nickname,
    score: player.score,
    online: player.online,
    isHost: player.id === game.hostId,
    isJudge: round?.judgeId === player.id,
    inRound: round?.expectedPlayerIds.includes(player.id) ?? false,
    hasSubmitted: round?.submissions.some((s) => s.playerId === player.id) ?? false,
    hasVoted: round ? Object.hasOwn(round.votes, player.id) : false,
    swappedThisRound: round?.swappedPlayerIds.includes(player.id) ?? false,
    handCount: player.hand.length,
  };
}

function submissionView(
  game: GameState,
  round: RoundState,
  submission: Submission,
  viewerId: PlayerId,
): SubmissionView {
  const id = submission.id ?? '';
  const reactions = reactionsView(round, submission.id, viewerId);
  if (isDecided(round)) {
    const voterIds = votesFor(round, submission.id);
    return {
      id,
      revealed: true,
      cards: responseCards(game, submission.cardIds),
      playerId: submission.playerId,
      reactions,
      ...(game.settings.mode === 'vote' ? { votes: voterIds.length, voterIds } : {}),
    };
  }
  if (!submission.revealed) return { id, revealed: false, reactions };
  return { id, revealed: true, cards: responseCards(game, submission.cardIds), reactions };
}

function roundView(game: GameState, round: RoundState, playerId: PlayerId): RoundView {
  const mine = round.submissions.find((submission) => submission.playerId === playerId);
  const judgingStarted = round.submissions.every((submission) => submission.id !== null);
  return {
    number: round.number,
    judgeId: round.judgeId,
    prompt: { ...currentPrompt(game, round) },
    submittedCount: round.submissions.length,
    submissions: judgingStarted
      ? round.submissions.map((submission) => submissionView(game, round, submission, playerId))
      : [],
    mySubmission: mine ? responseCards(game, mine.cardIds) : null,
    winners: round.winners.map((winner) => ({ ...winner })),
    voterIds: [...round.voterIds],
    myVote: round.votes[playerId] ?? null,
  };
}

function awardedPlayer(game: GameState, playerId: PlayerId): AwardedPlayer | null {
  const player =
    game.players.find((p) => p.id === playerId) ?? game.log.departed.find((p) => p.id === playerId);
  return player ? { id: player.id, nickname: player.nickname } : null;
}

function gameOverView(game: GameState, gameOver: GameOver): GameOverView {
  const earned = awardsFor(game.log);
  const awards = earned.awards.flatMap(({ kind, playerIds, count }) => {
    const players = playerIds.flatMap((id) => awardedPlayer(game, id) ?? []);
    return players.length > 0 ? [{ kind, players, count }] : [];
  });
  const best = earned.cardOfTheGame;
  const prompt = best ? game.cards.prompts[best.promptId] : undefined;
  const player = best ? awardedPlayer(game, best.playerId) : null;
  const cards = best ? responseCards(game, best.cardIds) : [];
  return {
    reason: gameOver.reason,
    winnerIds: [...gameOver.winnerIds],
    awards,
    cardOfTheGame:
      best && prompt && player && cards.length === best.cardIds.length
        ? {
            roundNumber: best.roundNumber,
            prompt: { ...prompt },
            cards,
            player,
            reactions: { ...best.reactions },
          }
        : null,
  };
}

export function viewFor(game: GameState, playerId: PlayerId): PlayerView {
  const me = findPlayer(game, playerId);
  return {
    playerId,
    phase: game.phase,
    settings: copySettings(game.settings),
    players: game.players.map((player) => summarize(game, player)),
    hand: me ? responseCards(game, me.hand) : [],
    round: game.round ? roundView(game, game.round, playerId) : null,
    gameOver: game.gameOver ? gameOverView(game, game.gameOver) : null,
  };
}
