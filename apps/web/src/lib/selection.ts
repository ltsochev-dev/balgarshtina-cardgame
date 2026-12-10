import type { CardId } from '@balgarshtina/protocol';

/**
 * Tapping a card in the hand. The order of the selection is the order the cards fill the
 * blanks. When the selection is full, a new card replaces the oldest one.
 */
export function toggleCard(selected: readonly CardId[], cardId: CardId, pick: number): CardId[] {
  if (selected.includes(cardId)) return selected.filter((id) => id !== cardId);
  const next = [...selected, cardId];
  return next.slice(Math.max(0, next.length - pick));
}
