import type { PromptCard as Prompt, ResponseCard as Response } from '@balgarshtina/protocol';
import type { ReactNode } from 'react';
import { fillText, promptParts } from '@/lib/prompt';
import { cn } from '@/lib/utils';

function pickLabel(pick: number): string {
  return `ИЗБЕРИ ${pick}`;
}

export function PromptCard({
  prompt,
  fills = [],
  className,
  compact = false,
}: {
  prompt: Prompt;
  fills?: readonly string[];
  className?: string;
  compact?: boolean;
}) {
  const parts = promptParts(prompt.text);
  return (
    <div
      className={cn(
        'flex shrink-0 flex-col justify-between gap-3 rounded-[18px] border border-edge bg-prompt shadow-[0_18px_40px_rgba(0,0,0,.5)]',
        compact
          ? 'min-h-28 w-full max-w-80 p-3.5 md:min-h-36 md:p-4'
          : 'min-h-[clamp(8.5rem,26dvh,18.75rem)] w-[min(14rem,58vw)] p-4 md:w-60 md:p-5',
        className,
      )}
    >
      <p
        className={cn(
          'm-0 font-extrabold leading-snug',
          compact ? 'text-[15px] md:text-base' : 'text-[15px] md:text-[clamp(16px,2.6dvh,21px)]',
        )}
      >
        {parts.map((part, index) => {
          if (part.kind === 'text') return <span key={part.key}>{part.text}</span>;
          const fill = fills[part.index];
          if (fill === undefined) {
            return (
              <span
                key={part.key}
                className="mx-0.5 inline-block w-18 border-b-3 border-foreground align-baseline md:w-24"
              />
            );
          }
          const before = parts[index - 1];
          const after = parts[index + 1];
          return (
            <span key={part.key} className="text-accent underline underline-offset-4">
              {fillText(
                fill,
                before?.kind === 'text' ? before.text : '',
                after?.kind === 'text' ? after.text : '',
              )}
            </span>
          );
        })}
      </p>
      <div className="flex items-center justify-between">
        <span className="rounded-full border border-[#5E5A66] px-2 py-1 text-[10px] font-bold tracking-widest md:text-[11px]">
          {pickLabel(prompt.pick)}
          {prompt.draw > 0 && ` · ТЕГЛИ ${prompt.draw}`}
        </span>
        <span className="font-display text-[11px] font-bold text-[#8E8A96]">Българщина</span>
      </div>
    </div>
  );
}

export function ResponseFace({
  cards,
  footer,
  className,
}: {
  cards: readonly Response[];
  footer?: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        'flex h-full w-full flex-col justify-between gap-2 rounded-[inherit] bg-response p-3 text-left text-response-ink md:p-4.5',
        className,
      )}
    >
      <div className="flex flex-col gap-2">
        {cards.map((card, index) => (
          <span
            key={card.id}
            className={cn(
              'text-sm leading-tight font-bold md:text-[15px]',
              index > 0 && 'border-t border-black/10 pt-2',
            )}
          >
            {card.text}
          </span>
        ))}
      </div>
      {footer ?? (
        <span className="font-display text-[8px] font-bold text-response-brand md:text-[10px]">
          Българщина
        </span>
      )}
    </div>
  );
}

export function CardBack({ className, children }: { className?: string; children?: ReactNode }) {
  return (
    <div
      className={cn(
        'flex h-full w-full flex-col items-center justify-center gap-2 rounded-[inherit] border border-edge bg-card-back',
        className,
      )}
    >
      <span aria-hidden="true" className="font-display text-4xl font-extrabold text-card-back-mark">
        Б
      </span>
      {children}
    </div>
  );
}

const PILE_ROTATIONS = [-6, 5, -2, 7, -4, 3];

export function CardPile({ count, total }: { count: number; total: number }) {
  const shown = Math.min(count, PILE_ROTATIONS.length);
  return (
    <div className="flex flex-col items-center gap-2.5">
      <div className="relative h-[clamp(5.5rem,16dvh,7.75rem)] w-[clamp(4.25rem,12dvh,6rem)] md:h-[clamp(8rem,26dvh,13.75rem)] md:w-[clamp(6.25rem,20dvh,10.5rem)]">
        {count === 0 && (
          <div className="absolute inset-2 rounded-xl border-2 border-dashed border-border md:inset-2.5" />
        )}
        {PILE_ROTATIONS.slice(0, shown).map((rotation) => (
          <div
            key={rotation}
            aria-hidden="true"
            className="absolute inset-2 rounded-[10px] shadow-[0_10px_24px_rgba(0,0,0,.35)] md:inset-2.5 md:rounded-[14px]"
            style={{ transform: `rotate(${rotation}deg)` }}
          >
            <CardBack className="[&>span]:text-2xl md:[&>span]:text-4xl" />
          </div>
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
