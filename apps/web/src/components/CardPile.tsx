import type { PlayerId, ResponseCard } from '@balgarshtina/protocol';
import { animate, motion, useReducedMotion } from 'motion/react';
import { useLayoutEffect, useRef, useState } from 'react';
import { CardBack } from '@/components/Cards';
import {
  arrivalOrder,
  firstVisibleBox,
  flyOffset,
  THROW_SPRING,
  tableTilt,
} from '@/lib/card-motion';

const MAX_SHOWN = 6;

function avatarBox(playerId: PlayerId) {
  const boxes = [...document.querySelectorAll(`[data-avatar="${CSS.escape(playerId)}"]`)].map(
    (element) => element.getBoundingClientRect(),
  );
  return firstVisibleBox(boxes, { width: window.innerWidth, height: window.innerHeight });
}

function PileBack({ playerId, flyIn }: { playerId: PlayerId; flyIn: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const reduceMotion = useReducedMotion();
  const tilt = tableTilt(playerId);
  const animateIn = flyIn && !reduceMotion;
  const [animateOnMount] = useState(animateIn);

  useLayoutEffect(() => {
    const element = ref.current;
    const pile = element?.parentElement;
    if (!animateOnMount || !element || !pile) return;
    const source = avatarBox(playerId);
    const target = pile.getBoundingClientRect();
    // On the TV the pile sits on a scaled stage, and the offsets must be in its unscaled pixels.
    const scale = pile.offsetWidth > 0 ? target.width / pile.offsetWidth : 1;
    const offset = source ? flyOffset(source, target) : null;
    const from = offset
      ? { ...offset, x: offset.x / scale, y: offset.y / scale, rotate: tilt - 30 }
      : { x: 0, y: -target.height / scale, scale: 1.15, rotate: tilt * 2 };
    const controls = animate(
      element,
      {
        x: [from.x, 0],
        y: [from.y, 0],
        scale: [from.scale, 1],
        rotate: [from.rotate, tilt],
        opacity: [0, 1],
      },
      { ...THROW_SPRING, opacity: { duration: 0.15 } },
    );
    return () => controls.stop();
  }, [animateOnMount, playerId, tilt]);

  return (
    <div
      ref={ref}
      aria-hidden="true"
      className="absolute inset-2 rounded-[10px] shadow-[0_10px_24px_rgba(0,0,0,.35)] md:inset-2.5 md:rounded-[14px]"
      style={{ transform: `rotate(${tilt}deg)`, opacity: animateOnMount ? 0 : 1 }}
    >
      <CardBack className="[&>span]:text-2xl md:[&>span]:text-4xl" />
    </div>
  );
}

/**
 * The cards played so far: a back for each other player, flying in from their avatar, and the
 * player's own cards face up on top, which arrive from the hand through their shared `layoutId`.
 */
export function CardPile({
  submitterIds,
  mine,
  count,
  total,
}: {
  submitterIds: readonly PlayerId[];
  mine: readonly ResponseCard[] | null;
  count: number;
  total: number;
}) {
  const [order, setOrder] = useState<string[]>(() => [...submitterIds]);
  const [presentOnMount] = useState(() => new Set(submitterIds));
  const nextOrder = arrivalOrder(order, submitterIds);
  if (nextOrder.join() !== order.join()) setOrder(nextOrder);

  return (
    <div className="flex flex-col items-center gap-2.5">
      <div className="relative z-10 h-[clamp(5.5rem,16dvh,7.75rem)] w-[clamp(4.25rem,12dvh,6rem)] md:h-[clamp(8rem,26dvh,13.75rem)] md:w-[clamp(6.25rem,20dvh,10.5rem)]">
        {count === 0 && (
          <div className="absolute inset-2 rounded-xl border-2 border-dashed border-border md:inset-2.5" />
        )}
        {nextOrder.slice(-MAX_SHOWN).map((playerId) => (
          <PileBack key={playerId} playerId={playerId} flyIn={!presentOnMount.has(playerId)} />
        ))}
        {mine?.map((card, index) => (
          <motion.div
            key={card.id}
            layoutId={card.id}
            className="absolute inset-2 flex flex-col overflow-hidden rounded-[10px] bg-response p-1.5 text-response-ink shadow-[0_10px_24px_rgba(0,0,0,.45)] md:inset-2.5 md:rounded-[14px] md:p-2.5"
            style={{ rotate: tableTilt(card.id), x: index * 6, y: index * 8 }}
            transition={{ layout: THROW_SPRING }}
          >
            <span className="text-[9px] leading-tight font-bold md:text-xs">{card.text}</span>
          </motion.div>
        ))}
      </div>
      <div className="text-center text-xs text-muted md:text-sm">
        <strong className="text-foreground">
          {count} от {total}
        </strong>{' '}
        изиграха
      </div>
    </div>
  );
}
