import type { GameEvent, PlayerId } from '@balgarshtina/protocol';
import { MIN_PLAYERS } from '@balgarshtina/protocol/constants';
import { discardResponses } from './decks';
import { findPlayer, nextHost } from './players';
import {
  advanceIfAllSubmitted,
  advanceIfAllVoted,
  clearRound,
  endGame,
  isDecided,
  skipRound,
} from './round';
import type { GameState, RoundState } from './types';

export function isMidGame(game: GameState): boolean {
  return (
    game.phase === 'submitting' ||
    game.phase === 'judging' ||
    game.phase === 'voting' ||
    game.phase === 'roundResult'
  );
}

export function removePlayer(
  game: GameState,
  events: GameEvent[],
  playerId: PlayerId,
  reason: 'playerLeft' | 'playerKicked',
): void {
  const player = findPlayer(game, playerId);
  if (!player) return;
  if (isMidGame(game)) {
    game.log.departed.push({ id: player.id, nickname: player.nickname, score: player.score });
  }
  discardResponses(game, player.hand);
  game.players = game.players.filter((other) => other.id !== playerId);
  events.push({ type: reason, playerId });
  const { firstJudge } = game.settings;
  if (firstJudge.kind === 'player' && firstJudge.playerId === playerId) {
    game.settings.firstJudge = { kind: 'host' };
  }
  if (game.hostId === playerId) {
    game.hostId = nextHost(game);
    if (game.hostId !== null) events.push({ type: 'hostChanged', playerId: game.hostId });
  }
  if (!isMidGame(game)) return;
  if (game.players.length < MIN_PLAYERS) {
    if (game.round && !isDecided(game.round)) clearRound(game);
    endGame(game, events, 'notEnoughPlayers');
    return;
  }
  withdrawFromRound(game, events, playerId);
}

function withdrawFromRound(game: GameState, events: GameEvent[], playerId: PlayerId): void {
  const round = game.round;
  if (!round) return;
  round.expectedPlayerIds = round.expectedPlayerIds.filter((id) => id !== playerId);
  if (game.phase === 'roundResult') return;
  if (round.judgeId === playerId) {
    skipRound(game, events);
    return;
  }
  const own = round.submissions.filter((submission) => submission.playerId === playerId);
  for (const submission of own) discardResponses(game, submission.cardIds);
  round.submissions = round.submissions.filter((submission) => submission.playerId !== playerId);
  if (game.phase === 'voting') {
    withdrawVotes(
      round,
      playerId,
      own.map((submission) => submission.id),
    );
    advanceIfAllVoted(game, events);
  } else if (game.phase === 'judging' && round.submissions.length === 0) skipRound(game, events);
  else advanceIfAllSubmitted(game, events);
}

/** Votes for a withdrawn submission are cancelled, so those voters choose again. */
function withdrawVotes(
  round: RoundState,
  playerId: PlayerId,
  withdrawn: readonly (string | null)[],
): void {
  round.voterIds = round.voterIds.filter((id) => id !== playerId);
  delete round.votes[playerId];
  for (const [voterId, choice] of Object.entries(round.votes)) {
    if (withdrawn.includes(choice)) delete round.votes[voterId];
  }
}
