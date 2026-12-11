import type { PlayerId, QuickPhrase } from '@balgarshtina/protocol';
import { create } from 'zustand';
import { PHRASE_BUBBLE_MS, type PhraseBubble } from '@/lib/phrases';
import { localStore } from '@/lib/storage';

interface PhraseStore {
  /** At most one bubble per player: a new phrase replaces the last. */
  bubbles: Record<PlayerId, PhraseBubble>;
  muted: boolean;
  lastSentAt: number | null;
}

export const usePhraseStore = create<PhraseStore>(() => ({
  bubbles: {},
  muted: localStore.phrasesMuted(),
  lastSentAt: null,
}));

let nextBubbleKey = 0;
const timers = new Map<PlayerId, ReturnType<typeof setTimeout>>();

export function showPhrase(playerId: PlayerId, phraseId: QuickPhrase): void {
  nextBubbleKey += 1;
  const bubble = { playerId, phraseId, key: nextBubbleKey };
  usePhraseStore.setState((store) => ({ bubbles: { ...store.bubbles, [playerId]: bubble } }));
  clearTimeout(timers.get(playerId));
  timers.set(
    playerId,
    setTimeout(() => {
      timers.delete(playerId);
      usePhraseStore.setState((store) => {
        const { [playerId]: _, ...rest } = store.bubbles;
        return { bubbles: rest };
      });
    }, PHRASE_BUBBLE_MS),
  );
}

export function markPhraseSent(at: number): void {
  usePhraseStore.setState({ lastSentAt: at });
}

export function setPhrasesMuted(muted: boolean): void {
  localStore.savePhrasesMuted(muted);
  usePhraseStore.setState({ muted });
}

export function clearPhrases(): void {
  for (const timer of timers.values()) clearTimeout(timer);
  timers.clear();
  usePhraseStore.setState({ bubbles: {}, lastSentAt: null });
}
