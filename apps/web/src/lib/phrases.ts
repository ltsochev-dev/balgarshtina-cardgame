import type { PlayerId, QuickPhrase } from '@balgarshtina/protocol';
import type { Box, Viewport } from './card-motion';

export const PHRASE_TEXT: Record<QuickPhrase, string> = {
  comeOn: 'Хайде бе!',
  boughtJudge: 'Съдията е купен',
  giveCards: 'Дай ми карти',
  wow: 'Еха!',
  hurry: 'Побързайте',
  notFunny: 'Не е смешно',
  genius: 'Гений!',
  again: 'Пак ли?!',
};

export const PHRASE_BUBBLE_MS = 3000;

export interface PhraseBubble {
  playerId: PlayerId;
  phraseId: QuickPhrase;
  /** Changes with every phrase, so a second phrase from the same player restarts the bubble. */
  key: number;
}

/** A muted device hides other players' bubbles, never the player's own. */
export function visibleBubbles(
  bubbles: readonly PhraseBubble[],
  { muted, myId }: { muted: boolean; myId: PlayerId | null },
): PhraseBubble[] {
  return muted ? bubbles.filter((bubble) => bubble.playerId === myId) : [...bubbles];
}

/** Milliseconds until the player may send another phrase; the server refuses earlier ones. */
export function phraseCooldownLeft(lastSentAt: number | null, now: number, cooldownMs: number) {
  if (lastSentAt === null) return 0;
  return Math.max(0, lastSentAt + cooldownMs - now);
}

export type BubbleSide = 'below' | 'right' | 'left';

/** Below 1024 px the strip of avatars runs across the top (or the lobby list is narrow). */
export const SIDE_BUBBLES_MIN_WIDTH = 1024;
const EDGE_MARGIN = 88;
const GAP = 8;

export interface BubblePosition {
  side: BubbleSide;
  x: number;
  y: number;
}

/**
 * Where a bubble goes, next to the sender's avatar: below it on narrow screens, otherwise beside it,
 * on the side that faces the middle of the screen (the list is on the left, the TV's scoreboard on
 * the right). `x` and `y` are the point the bubble's tail touches.
 */
export function bubblePosition(avatar: Box, viewport: Viewport): BubblePosition {
  const centerX = avatar.left + avatar.width / 2;
  const centerY = avatar.top + avatar.height / 2;
  if (viewport.width < SIDE_BUBBLES_MIN_WIDTH) {
    const x = Math.min(Math.max(centerX, EDGE_MARGIN), viewport.width - EDGE_MARGIN);
    return { side: 'below', x, y: avatar.top + avatar.height + GAP };
  }
  return centerX < viewport.width / 2
    ? { side: 'right', x: avatar.left + avatar.width + GAP, y: centerY }
    : { side: 'left', x: avatar.left - GAP, y: centerY };
}
