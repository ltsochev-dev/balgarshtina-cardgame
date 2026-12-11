import type { PlayerSummary, PlayerView } from '@balgarshtina/protocol';
import { Crown, MoreVertical, RefreshCw } from 'lucide-react';
import { Avatar } from '@/components/Avatar';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { sendAction } from '@/game/store';
import { me, playerStatus, type StatusTone } from '@/lib/players';
import { cn } from '@/lib/utils';

const TONE_CLASS: Record<StatusTone, string> = {
  default: 'text-foreground',
  accent: 'text-accent',
  success: 'text-success',
  muted: 'text-muted',
};

const DOT_CLASS: Record<StatusTone, string> = {
  default: 'bg-accent',
  accent: 'bg-accent',
  success: 'bg-success',
  muted: 'bg-muted',
};

function canSkip(view: PlayerView, player: PlayerSummary): boolean {
  return view.phase === 'submitting' && player.inRound && !player.hasSubmitted && !player.isJudge;
}

function HostActions({ view, player }: { view: PlayerView; player: PlayerSummary }) {
  const isSelf = player.id === view.playerId;
  const skippable = canSkip(view, player);
  if (isSelf && !skippable) return null;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className="size-9"
          aria-label={`Действия за ${player.nickname}`}
        >
          <MoreVertical className="size-4" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {skippable && (
          <DropdownMenuItem
            onSelect={() => sendAction({ type: 'skipPlayer', playerId: player.id })}
          >
            Пропусни този рунд
          </DropdownMenuItem>
        )}
        {!isSelf && (
          <DropdownMenuItem
            destructive
            onSelect={() => {
              if (window.confirm(`Да изгоним ли ${player.nickname} от стаята?`)) {
                sendAction({ type: 'kick', playerId: player.id });
              }
            }}
          >
            Изгони от стаята
          </DropdownMenuItem>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function PlayersList({
  view,
  showScores = true,
}: {
  view: PlayerView;
  showScores?: boolean;
}) {
  const amHost = me(view)?.isHost ?? false;
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex justify-between px-3 pb-2 text-xs font-bold tracking-widest text-muted">
        <span>ИГРАЧИ · {view.players.length}</span>
        {showScores && <span>ТОЧКИ</span>}
      </div>
      <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
        {view.players.map((player) => {
          const isMe = player.id === view.playerId;
          const status = playerStatus(view, player);
          return (
            <li
              key={player.id}
              className={cn('flex items-center gap-3 rounded-2xl px-3 py-2.5', isMe && 'bg-raised')}
            >
              <Avatar player={player} isMe={isMe} />
              <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                <div className="flex min-w-0 items-center gap-1.5 text-[15px] font-semibold">
                  <span className="truncate">
                    {player.nickname}
                    {isMe && <span className="font-normal text-muted"> (ти)</span>}
                  </span>
                  {player.isHost && (
                    <Crown
                      role="img"
                      aria-label="Домакин"
                      className="size-4 shrink-0 text-accent"
                    />
                  )}
                  {player.swappedThisRound && view.phase === 'submitting' && (
                    <RefreshCw
                      role="img"
                      aria-label="Смени картите си този рунд"
                      className="size-3.5 shrink-0 text-muted"
                    />
                  )}
                  {player.isJudge && view.phase !== 'gameOver' && (
                    <span className="shrink-0 rounded-full bg-accent px-1.5 py-0.5 text-[10px] font-extrabold tracking-wide text-on-accent">
                      СЪДИЯ
                    </span>
                  )}
                </div>
                <div
                  className={cn('flex items-center gap-1.5 text-[13px]', TONE_CLASS[status.tone])}
                >
                  <span
                    aria-hidden="true"
                    className={cn(
                      'size-2 rounded-full',
                      player.online ? DOT_CLASS[status.tone] : 'border-2 border-muted',
                    )}
                  />
                  {status.label}
                </div>
              </div>
              {showScores && <span className="font-display text-lg font-bold">{player.score}</span>}
              {amHost && <HostActions view={view} player={player} />}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
