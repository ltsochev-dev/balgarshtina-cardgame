import type { CardId, ResponseCard } from '@balgarshtina/protocol';
import { useRef } from 'react';
import { useElementWidth } from '@/hooks/use-element-width';
import { useIsDesktop } from '@/hooks/use-media-query';
import { fanLayout } from '@/lib/hand-layout';
import { cn } from '@/lib/utils';

const SIZES = {
  desktop: { width: 180, height: 240, maxStep: 140, pivot: 1.2 },
  mobile: { width: 128, height: 180, maxStep: 70, pivot: 1.3 },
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
  const width = useElementWidth(containerRef);
  const size = useIsDesktop() ? SIZES.desktop : SIZES.mobile;
  const slots = fanLayout({
    count: cards.length,
    containerWidth: width,
    cardWidth: size.width,
    pivotDepth: size.height * size.pivot,
    selected: cards.map((card) => selected.includes(card.id)),
    maxStep: size.maxStep,
  });

  return (
    <div
      ref={containerRef}
      className="relative w-full shrink-0"
      style={{ height: size.height + 90 }}
    >
      {width > 0 &&
        cards.map((card, index) => {
          const slot = slots[index];
          if (!slot) return null;
          const order = selected.indexOf(card.id);
          const isSelected = order >= 0;
          return (
            <button
              key={card.id}
              type="button"
              disabled={disabled}
              aria-pressed={isSelected}
              onClick={() => onToggle(card.id)}
              className={cn(
                'hand-card absolute flex flex-col justify-between rounded-xl border-none bg-response p-3 text-left text-response-ink md:rounded-2xl md:p-5',
                isSelected
                  ? 'shadow-[0_0_0_4px_var(--color-accent),0_24px_40px_rgba(0,0,0,.5)]'
                  : 'shadow-[0_10px_24px_rgba(0,0,0,.35)]',
                disabled && 'brightness-75',
              )}
              style={{
                bottom: 40,
                left: slot.left,
                width: size.width,
                height: size.height,
                transformOrigin: `50% ${size.pivot * 100}%`,
                transform: `translateY(${slot.y}px) rotate(${slot.rotate}deg)`,
                zIndex: slot.z,
              }}
            >
              <span className="text-sm leading-tight font-bold md:text-lg">{card.text}</span>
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
