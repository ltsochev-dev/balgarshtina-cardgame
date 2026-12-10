import type { CardId, ResponseCard } from '@balgarshtina/protocol';
import { useRef } from 'react';
import { useElementSize } from '@/hooks/use-element-size';
import { useIsDesktop } from '@/hooks/use-media-query';
import { fanLayout, handSize } from '@/lib/hand-layout';
import { cn } from '@/lib/utils';

const SIZES = {
  desktop: { maxHeight: 240, minHeight: 120, aspect: 0.75, stepRatio: 0.78, pivot: 1.2 },
  mobile: { maxHeight: 180, minHeight: 96, aspect: 0.71, stepRatio: 0.55, pivot: 1.3 },
};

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
  const fontSize = Math.round(card.cardWidth * 0.105);
  const slots = fanLayout({
    count: cards.length,
    containerWidth: width,
    cardWidth: card.cardWidth,
    pivotDepth: card.cardHeight * size.pivot,
    selected: cards.map((response) => selected.includes(response.id)),
    maxStep: card.cardWidth * size.stepRatio,
    lift: card.lift,
  });

  return (
    <div ref={containerRef} className="relative min-h-40 w-full flex-1">
      {width > 0 &&
        height > 0 &&
        cards.map((response, index) => {
          const slot = slots[index];
          if (!slot) return null;
          const order = selected.indexOf(response.id);
          const isSelected = order >= 0;
          return (
            <button
              key={response.id}
              type="button"
              disabled={disabled}
              aria-pressed={isSelected}
              onClick={() => onToggle(response.id)}
              className={cn(
                'hand-card absolute flex flex-col justify-between rounded-xl border-none bg-response text-left text-response-ink md:rounded-2xl',
                isSelected
                  ? 'shadow-[0_0_0_4px_var(--color-accent),0_24px_40px_rgba(0,0,0,.5)]'
                  : 'shadow-[0_10px_24px_rgba(0,0,0,.35)]',
                disabled && 'brightness-75',
              )}
              style={{
                bottom: card.bottom,
                left: slot.left,
                width: card.cardWidth,
                height: card.cardHeight,
                padding: Math.round(card.cardWidth * 0.1),
                fontSize,
                transformOrigin: `50% ${size.pivot * 100}%`,
                transform: `translateY(${slot.y}px) rotate(${slot.rotate}deg)`,
                zIndex: slot.z,
              }}
            >
              <span className="leading-tight font-bold">{response.text}</span>
              <span className="flex items-center justify-between">
                <span className="font-display text-[8px] font-bold text-response-brand md:text-[10px]">
                  Българщина
                </span>
                {isSelected && pick > 1 && (
                  <span className="flex size-6 items-center justify-center rounded-full bg-accent text-xs font-extrabold text-on-accent">
                    {order + 1}
                  </span>
                )}
              </span>
            </button>
          );
        })}
    </div>
  );
}
