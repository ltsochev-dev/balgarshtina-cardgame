import type { PlayerId } from '@balgarshtina/protocol';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useState } from 'react';
import { usePhraseStore } from '@/game/phrases';
import { firstVisibleBox } from '@/lib/card-motion';
import {
  type BubblePosition,
  type BubbleSide,
  bubblePosition,
  PHRASE_TEXT,
  type PhraseBubble,
  visibleBubbles,
} from '@/lib/phrases';
import { cn } from '@/lib/utils';

function avatarPosition(playerId: PlayerId): BubblePosition | null {
  const boxes = [...document.querySelectorAll(`[data-avatar="${CSS.escape(playerId)}"]`)].map(
    (element) => element.getBoundingClientRect(),
  );
  const viewport = { width: window.innerWidth, height: window.innerHeight };
  const box = firstVisibleBox(boxes, viewport);
  return box ? bubblePosition(box, viewport) : null;
}

/** Re-renders on resize and on any scroll, so bubbles follow their avatars. */
function useLayoutTick(): number {
  const [tick, setTick] = useState(0);
  useEffect(() => {
    let frame = 0;
    const bump = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => setTick((current) => current + 1));
    };
    window.addEventListener('resize', bump);
    window.addEventListener('scroll', bump, true);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('resize', bump);
      window.removeEventListener('scroll', bump, true);
    };
  }, []);
  return tick;
}

const PLACEMENT: Record<BubbleSide, string> = {
  below: '-translate-x-1/2',
  right: '-translate-y-1/2',
  left: '-translate-x-full -translate-y-1/2',
};

const TAIL: Record<BubbleSide, string> = {
  below: 'left-1/2 -top-1.5 -translate-x-1/2',
  right: '-left-1.5 top-1/2 -translate-y-1/2',
  left: '-right-1.5 top-1/2 -translate-y-1/2',
};

const ENTER: Record<BubbleSide, { x: number; y: number }> = {
  below: { x: 0, y: -6 },
  right: { x: -6, y: 0 },
  left: { x: 6, y: 0 },
};

function Bubble({ bubble, large }: { bubble: PhraseBubble; large: boolean }) {
  const position = avatarPosition(bubble.playerId);
  if (!position) return null;
  return (
    <div
      className={cn('pointer-events-none fixed z-40', PLACEMENT[position.side])}
      style={{ left: position.x, top: position.y }}
    >
      <motion.div
        role="status"
        className={cn(
          'relative rounded-2xl bg-foreground font-bold whitespace-nowrap text-background shadow-[0_8px_20px_rgba(0,0,0,.45)]',
          large ? 'px-5 py-3 text-[clamp(18px,1.8vw,32px)]' : 'px-3 py-1.5 text-sm',
        )}
        initial={{ opacity: 0, scale: 0.6, ...ENTER[position.side] }}
        animate={{ opacity: 1, scale: 1, x: 0, y: 0 }}
        exit={{ opacity: 0, scale: 0.8 }}
        transition={{ type: 'spring', stiffness: 500, damping: 26 }}
      >
        <span
          aria-hidden="true"
          className={cn('absolute size-3 rotate-45 bg-foreground', TAIL[position.side])}
        />
        <span className="relative">{PHRASE_TEXT[bubble.phraseId]}</span>
      </motion.div>
    </div>
  );
}

/**
 * Quick phrases as speech bubbles next to the sender's avatar, wherever it is on screen: the
 * players list, the phone's avatar strip or the TV's scoreboard. The TV has no mute.
 */
export function PhraseBubbles({ myId, large = false }: { myId: PlayerId | null; large?: boolean }) {
  const bubbles = usePhraseStore((store) => store.bubbles);
  const muted = usePhraseStore((store) => store.muted);
  useLayoutTick();
  const shown = visibleBubbles(Object.values(bubbles), { muted: muted && !large, myId });
  return (
    <AnimatePresence>
      {shown.map((bubble) => (
        <Bubble key={bubble.key} bubble={bubble} large={large} />
      ))}
    </AnimatePresence>
  );
}
