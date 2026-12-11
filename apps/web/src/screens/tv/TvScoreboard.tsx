import type { PlayerView } from '@balgarshtina/protocol';
import { Check, Crown } from 'lucide-react';
import { Avatar } from '@/components/Avatar';
import { isDoneThisPhase, playerStatus, type StatusTone } from '@/lib/players';
import { cn } from '@/lib/utils';

const TONE_CLASS: Record<StatusTone, string> = {
  default: 'text-foreground',
  accent: 'text-accent',
  success: 'text-success',
  muted: 'text-muted',
};

/** The scoreboard down the TV's side; quick phrases pop up next to its avatars. */
export function TvScoreboard({ view }: { view: PlayerView }) {
  const inGame = view.phase !== 'lobby';
  return (
    <div className="flex min-h-0 flex-col gap-2">
      <div className="flex justify-between px-2 text-xs font-bold tracking-widest text-muted">
        <span>ИГРАЧИ · {view.players.length}</span>
        {inGame && <span>ТОЧКИ</span>}
      </div>
      <ul className="m-0 flex min-h-0 list-none flex-col gap-1 overflow-hidden p-0">
        {view.players.map((player) => {
          const status = playerStatus(view, player);
          const done = inGame && isDoneThisPhase(view, player) && view.phase !== 'gameOver';
          return (
            <li key={player.id} className="flex items-center gap-3 rounded-2xl px-2 py-1.5">
              <div className="relative">
                <Avatar
                  player={player}
                  isMe={false}
                  ring={player.isJudge && view.phase !== 'gameOver'}
                  className="size-11 text-lg"
                />
                {done && (
                  <span className="absolute -top-1 -right-1.5 flex size-5 items-center justify-center rounded-full bg-success">
                    <Check className="size-3.5 text-background" strokeWidth={3.5} />
                  </span>
                )}
              </div>
              <div className="flex min-w-0 flex-1 flex-col">
                <div className="flex min-w-0 items-center gap-1.5 text-lg font-semibold">
                  <span className="truncate">{player.nickname}</span>
                  {player.isHost && <Crown className="size-4 shrink-0 text-accent" />}
                </div>
                <span className={cn('truncate text-sm', TONE_CLASS[status.tone])}>
                  {status.label}
                </span>
              </div>
              {inGame && <span className="font-display text-3xl font-bold">{player.score}</span>}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
