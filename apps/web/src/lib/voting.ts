import type { PlayerId, PlayerView, RoundView } from '@balgarshtina/protocol';
import { nicknameOf } from './players';

/** Seconds between two cards flipping when voting opens, so it still feels like a reveal. */
export const VOTE_FLIP_STAGGER = 0.14;

export function voteFlipDelay(index: number): number {
  return index * VOTE_FLIP_STAGGER;
}

export interface VotingState {
  isVoter: boolean;
  myVote: string | null;
  votedCount: number;
  voterCount: number;
}

export function votingState(view: PlayerView, round: RoundView): VotingState {
  const voters = new Set(round.voterIds);
  return {
    isVoter: voters.has(view.playerId),
    myVote: round.myVote,
    votedCount: view.players.filter((player) => voters.has(player.id) && player.hasVoted).length,
    voterCount: voters.size,
  };
}

function joinNames(names: readonly string[]): string {
  if (names.length <= 1) return names.join('');
  return `${names.slice(0, -1).join(', ')} и ${names.at(-1)}`;
}

/** "Ти" (first) for the viewer; a voter who has since left shows as "Някой". */
export function voterNames(view: PlayerView, voterIds: readonly PlayerId[]): string {
  const mine = voterIds.includes(view.playerId);
  const others = voterIds.filter((id) => id !== view.playerId).map((id) => nicknameOf(view, id));
  return joinNames(mine ? ['Ти', ...others] : others);
}

export function votesLabel(count: number): string {
  return `${count} ${count === 1 ? 'глас' : 'гласа'}`;
}

/** The result heading: one winner, or a shared win when the vote was tied. */
export function winnersTitle(view: PlayerView, winnerIds: readonly PlayerId[]): string {
  const iWon = winnerIds.includes(view.playerId);
  const others = winnerIds.filter((id) => id !== view.playerId).map((id) => nicknameOf(view, id));
  if (winnerIds.length === 1) {
    return iWon ? 'Ти печелиш рунда!' : `${others[0]} печели рунда!`;
  }
  return iWon
    ? `Равенство! Ти и ${joinNames(others)} печелите по точка`
    : `Равенство! ${joinNames(others)} печелят по точка`;
}
