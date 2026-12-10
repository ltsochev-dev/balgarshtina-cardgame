import type { PlayerView, RoundView } from '@balgarshtina/protocol';
import type { ReactNode } from 'react';
import { Avatar } from '@/components/Avatar';
import { findPlayer } from '@/lib/players';

export function JudgeLine({ view, round }: { view: PlayerView; round: RoundView }) {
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
    <div className="flex flex-col gap-1 px-4 md:items-center md:gap-2 md:px-6 md:pt-7 md:text-center">
      <div className="hidden md:block">
        <JudgeLine view={view} round={round} />
      </div>
      <h1 className="m-0 font-display text-lg font-bold md:text-2xl">{title}</h1>
      {subtitle && <div className="min-h-5 text-[13px] text-muted md:text-sm">{subtitle}</div>}
    </div>
  );
}

export function ActionBar({ children }: { children: ReactNode }) {
  return (
    <div className="flex shrink-0 items-center justify-center gap-3 px-4 pt-2 pb-6 md:h-21 md:pb-2">
      {children}
    </div>
  );
}
