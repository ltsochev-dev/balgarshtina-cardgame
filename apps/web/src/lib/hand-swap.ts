import { type CardId, HAND_SWAP_COST, type PlayerView } from '@balgarshtina/protocol';
import { me } from './players';

export interface HandSwapState {
  visible: boolean;
  /** Why the button is disabled, shown on it; null when the swap can be used. */
  blockedBy: string | null;
}

export function handSwapState(view: PlayerView): HandSwapState {
  const self = me(view);
  if (view.phase !== 'submitting' || !self || view.round?.mySubmission) {
    return { visible: false, blockedBy: null };
  }
  if (self.swappedThisRound) return { visible: true, blockedBy: 'вече смени' };
  if (self.score < HAND_SWAP_COST) return { visible: true, blockedBy: 'нямаш точки' };
  if (view.hand.length === 0) return { visible: true, blockedBy: 'нямаш карти' };
  return { visible: true, blockedBy: null };
}

/** A hand that shares no card with the one before it was swapped, not topped up or played from. */
export function isSwappedHand(before: readonly CardId[], after: readonly CardId[]): boolean {
  if (before.length === 0 || after.length === 0) return false;
  const old = new Set(before);
  return after.every((id) => !old.has(id));
}
