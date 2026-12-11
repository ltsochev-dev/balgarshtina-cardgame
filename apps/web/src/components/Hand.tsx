import type { CardId, ResponseCard } from '@balgarshtina/protocol';
import { motion } from 'motion/react';
import { useLayoutEffect, useRef, useState } from 'react';
import { useElementSize } from '@/hooks/use-element-size';
import { useIsDesktop } from '@/hooks/use-media-query';
import { CARD_SPRING, THROW_SPRING } from '@/lib/card-motion';
import { type FanSlot, fanLayout, type HandSize, handSize } from '@/lib/hand-layout';
import { isSwappedHand } from '@/lib/hand-swap';
import { cn } from '@/lib/utils';

const SIZES = {
  desktop: { maxHeight: 240, minHeight: 120, aspect: 0.75, stepRatio: 0.78, pivot: 1.2 },
  mobile: { maxHeight: 180, minHeight: 96, aspect: 0.71, stepRatio: 0.55, pivot: 1.3 },
};

const DEAL_STAGGER = 0.04;
const DISCARD_STAGGER = 0.03;
const DISCARD_SECONDS = 0.45;

const CARD_CLASS =
  'absolute left-0 flex flex-col justify-between rounded-xl border-none bg-response text-left text-response-ink md:rounded-2xl';

function cardStyle(size: HandSize, pivot: number, z: number) {
  return {
    bottom: size.bottom,
    width: size.cardWidth,
    height: size.cardHeight,
    padding: Math.round(size.cardWidth * 0.1),
    fontSize: Math.round(size.cardWidth * 0.105),
    originY: pivot,
    zIndex: z,
  };
}

function CardFace({ text, order }: { text: string; order: number | null }) {
  return (
    <>
      <span className="leading-tight font-bold">{text}</span>
      <span className="flex items-center justify-between">
        <span className="font-display text-[8px] font-bold text-response-brand md:text-[10px]">
          Българщина
        </span>
        {order !== null && (
          <span className="flex size-6 items-center justify-center rounded-full bg-accent text-xs font-extrabold text-on-accent">
            {order}
          </span>
        )}
      </span>
    </>
  );
}

interface Discarded {
  cards: readonly ResponseCard[];
  slots: readonly FanSlot[];
  size: HandSize;
}

/** The swapped-out hand: copies without layout ids, so they fly off without touching the cards that replace them. */
function DiscardedHand({
  discarded,
  pivot,
  flyTo,
  onDone,
}: {
  discarded: Discarded;
  pivot: number;
  flyTo: number;
  onDone: () => void;
}) {
  const last = discarded.cards.length - 1;
  return discarded.cards.map((response, index) => {
    const slot = discarded.slots[index];
    if (!slot) return null;
    return (
      <motion.div
        key={response.id}
        aria-hidden="true"
        className={cn(CARD_CLASS, 'pointer-events-none shadow-[0_10px_24px_rgba(0,0,0,.35)]')}
        style={cardStyle(discarded.size, pivot, 100 + slot.z)}
        initial={{ x: slot.left, y: slot.y, rotate: slot.rotate, opacity: 1 }}
        animate={{ x: flyTo, y: slot.y - 60, rotate: slot.rotate + 40, opacity: 0 }}
        transition={{ duration: DISCARD_SECONDS, ease: 'easeIn', delay: index * DISCARD_STAGGER }}
        onAnimationComplete={() => {
          if (index === last) onDone();
        }}
      >
        <CardFace text={response.text} order={null} />
      </motion.div>
    );
  });
}

function HandCard({
  response,
  slot,
  size,
  pivot,
  dealDelay,
  order,
  selected,
  disabled,
  onToggle,
}: {
  response: ResponseCard;
  slot: FanSlot;
  size: HandSize;
  pivot: number;
  dealDelay: number;
  order: number | null;
  selected: boolean;
  disabled: boolean;
  onToggle: (cardId: CardId) => void;
}) {
  const [dealt, setDealt] = useState(false);
  const delay = dealt ? 0 : dealDelay;
  return (
    <motion.button
      layoutId={response.id}
      type="button"
      disabled={disabled}
      aria-pressed={selected}
      onClick={() => onToggle(response.id)}
      className={cn(
        CARD_CLASS,
        selected
          ? 'shadow-[0_0_0_4px_var(--color-accent),0_24px_40px_rgba(0,0,0,.5)]'
          : 'shadow-[0_10px_24px_rgba(0,0,0,.35)]',
        disabled && 'brightness-75',
      )}
      style={cardStyle(size, pivot, slot.z)}
      initial={{ x: slot.left, y: slot.y + size.cardHeight, rotate: 0, opacity: 0 }}
      animate={{ x: slot.left, y: slot.y, rotate: slot.rotate, opacity: 1 }}
      transition={{
        ...CARD_SPRING,
        delay,
        opacity: { duration: 0.2, delay },
        layout: THROW_SPRING,
      }}
      onAnimationComplete={() => setDealt(true)}
    >
      <CardFace text={response.text} order={order} />
    </motion.button>
  );
}

export function Hand({
  cards,
  selected,
  onToggle,
  pick,
  disabled = false,
}: {
  cards: readonly ResponseCard[];
  selected: readonly CardId[];
  onToggle: (cardId: CardId) => void;
  pick: number;
  disabled?: boolean;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const { width, height } = useElementSize(containerRef);
  const size = useIsDesktop() ? SIZES.desktop : SIZES.mobile;
  const card = handSize({
    count: cards.length,
    containerHeight: height,
    maxCardHeight: size.maxHeight,
    minCardHeight: size.minHeight,
    aspect: size.aspect,
    pivot: size.pivot,
  });
  const slots = fanLayout({
    count: cards.length,
    containerWidth: width,
    cardWidth: card.cardWidth,
    pivotDepth: card.cardHeight * size.pivot,
    selected: cards.map((response) => selected.includes(response.id)),
    maxStep: card.cardWidth * size.stepRatio,
    lift: card.lift,
  });

  const [discarded, setDiscarded] = useState<Discarded | null>(null);
  const previous = useRef<Discarded>({ cards, slots, size: card });
  const cardIds = cards.map((response) => response.id).join();
  useLayoutEffect(() => {
    const before = previous.current;
    const swapped = isSwappedHand(
      before.cards.map((response) => response.id),
      cardIds.split(','),
    );
    if (swapped) setDiscarded(before);
  }, [cardIds]);
  useLayoutEffect(() => {
    previous.current = { cards, slots, size: card };
  });
  const dealAfter = discarded ? DISCARD_SECONDS * 0.6 : 0;

  return (
    <div ref={containerRef} className="relative isolate min-h-40 w-full flex-1">
      {width > 0 &&
        height > 0 &&
        cards.map((response, index) => {
          const slot = slots[index];
          if (!slot) return null;
          const order = selected.indexOf(response.id);
          const isSelected = order >= 0;
          return (
            <HandCard
              key={response.id}
              response={response}
              slot={slot}
              size={card}
              pivot={size.pivot}
              dealDelay={dealAfter + index * DEAL_STAGGER}
              order={pick > 1 && isSelected ? order + 1 : null}
              selected={isSelected}
              disabled={disabled}
              onToggle={onToggle}
            />
          );
        })}
      {discarded && (
        <DiscardedHand
          discarded={discarded}
          pivot={size.pivot}
          flyTo={width + card.cardWidth}
          onDone={() => setDiscarded(null)}
        />
      )}
    </div>
  );
}
