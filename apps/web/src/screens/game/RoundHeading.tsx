import type { PlayerView, RoundView } from '@balgarshtina/protocol';
import { Children, type ReactNode } from 'react';
import { Avatar } from '@/components/Avatar';
import { findPlayer } from '@/lib/players';
import { cn } from '@/lib/utils';

export function JudgeLine({ view, round }: { view: PlayerView; round: RoundView }) {
  if (round.judgeId === null) {
    return (
      <div className="flex items-center gap-2 text-[13px] text-muted">
        <span className="rounded-full bg-surface px-2 py-0.5 text-[10px] font-extrabold tracking-wide text-foreground">
          БЕЗ СЪДИЯ
        </span>
        Всички гласуват за най-смешната карта
      </div>
    );
  }
  if (round.judgeId === view.playerId) {
    return (
      <div className="flex items-center gap-2 text-[13px] text-muted">
        <span className="rounded-full bg-accent px-2 py-0.5 text-[10px] font-extrabold tracking-wide text-on-accent">
          СЪДИЯ
        </span>
        Ти избираш победителя този рунд
      </div>
    );
  }
  const judge = findPlayer(view, round.judgeId);
  if (!judge) return null;
  return (
    <div className="flex items-center gap-2 text-[13px] text-muted">
      <Avatar player={judge} isMe={false} className="size-5.5 text-[11px]" />
      {judge.nickname} е съдия този рунд
    </div>
  );
}

export function RoundHeading({
  view,
  round,
  title,
  subtitle,
}: {
  view: PlayerView;
  round: RoundView;
  title: ReactNode;
  subtitle?: ReactNode;
}) {
  return (
    <div className="flex shrink-0 flex-col gap-0.5 px-4 pt-1 md:items-center md:gap-1 md:px-6 md:pt-4 md:text-center">
      <div className="hidden md:block">
        <JudgeLine view={view} round={round} />
      </div>
      <h1 className="m-0 font-display text-base leading-tight font-bold md:text-xl">{title}</h1>
      {subtitle && <div className="min-h-4 truncate text-xs text-muted md:text-sm">{subtitle}</div>}
    </div>
  );
}

/** The phase's main button: outside the scrolling area, so it is always on screen. */
export function ActionBar({ children }: { children: ReactNode }) {
  if (Children.toArray(children).length === 0) return null;
  return (
    <div className="flex min-h-16 shrink-0 items-center justify-center gap-3 border-t border-border/60 px-4 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] md:min-h-18">
      {children}
    </div>
  );
}

/** The part of a phase above the action bar; scrolls only if it can't fit. */
export function PhaseBody({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div data-scroll className={cn('flex min-h-0 flex-1 flex-col overflow-y-auto', className)}>
      {children}
    </div>
  );
}
