import {
  type PlayerId,
  REACTION_KINDS,
  type ReactionCounts,
  type ReactionKind,
  type SubmissionId,
  type SubmissionReactions,
} from '@balgarshtina/protocol';
import type { RoundState } from './types';

export function reactionCounts(
  round: RoundState,
  submissionId: SubmissionId | null,
): ReactionCounts {
  const placed = submissionId === null ? undefined : round.reactions[submissionId];
  return Object.fromEntries(
    REACTION_KINDS.map((kind) => [kind, placed?.[kind]?.length ?? 0]),
  ) as ReactionCounts;
}

export function reactionsView(
  round: RoundState,
  submissionId: SubmissionId | null,
  viewerId: PlayerId | null,
): SubmissionReactions {
  const placed = submissionId === null ? undefined : round.reactions[submissionId];
  return {
    counts: reactionCounts(round, submissionId),
    mine: REACTION_KINDS.filter(
      (kind) => viewerId !== null && (placed?.[kind]?.includes(viewerId) ?? false),
    ),
  };
}

export function toggleReaction(
  round: RoundState,
  submissionId: SubmissionId,
  reaction: ReactionKind,
  playerId: PlayerId,
): void {
  const placed = round.reactions[submissionId] ?? {};
  const players = placed[reaction] ?? [];
  const next = players.includes(playerId)
    ? players.filter((id) => id !== playerId)
    : [...players, playerId];
  if (next.length > 0) placed[reaction] = next;
  else delete placed[reaction];
  round.reactions[submissionId] = placed;
}
