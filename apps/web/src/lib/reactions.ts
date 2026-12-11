import {
  REACTION_KINDS,
  type ReactionKind,
  type SubmissionReactions,
} from '@balgarshtina/protocol';

export const REACTION_EMOJI: Record<ReactionKind, string> = {
  laugh: '😂',
  fire: '🔥',
  skull: '💀',
  down: '👎',
};

export const REACTION_LABELS: Record<ReactionKind, string> = {
  laugh: 'Смешно',
  fire: 'Огън',
  skull: 'Умрях',
  down: 'Бууу',
};

/** The reactions someone else just added: a count went up by more than the viewer's own change. */
export function reactionsAddedByOthers(
  before: SubmissionReactions,
  after: SubmissionReactions,
): ReactionKind[] {
  return REACTION_KINDS.filter((kind) => {
    const ownChange = Number(after.mine.includes(kind)) - Number(before.mine.includes(kind));
    return after.counts[kind] - before.counts[kind] > ownChange;
  });
}
