import type { PlayerView } from '@balgarshtina/protocol';
import { Link2, LogOut, Menu, SkipForward, SquarePen, Users } from 'lucide-react';
import { type ReactNode, useState } from 'react';
import { InviteButton, InvitePanel } from '@/components/Invite';
import { Logo } from '@/components/Logo';
import { PhraseButton } from '@/components/PhraseSheet';
import { PlayersList } from '@/components/PlayersList';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { sendAction, useRoomStore } from '@/game/store';
import { openSuggestCard } from '@/lib/card-suggestion';
import { me } from '@/lib/players';
import { navigate } from '@/lib/router';
import { localStore } from '@/lib/storage';

export function leaveRoom(code: string): void {
  if (!window.confirm('Да напуснеш ли играта? Точките ти ще се загубят.')) return;
  const sent = useRoomStore.getState().connection?.send({ type: 'leave' }) ?? null;
  if (sent === null) {
    localStore.forgetSession(code);
    navigate('/');
  }
}

export function RoomHeader({
  code,
  view,
  info,
}: {
  code: string;
  view: PlayerView;
  info?: ReactNode;
}) {
  const [playersOpen, setPlayersOpen] = useState(false);
  const [inviteOpen, setInviteOpen] = useState(false);
  const watchers = useRoomStore((store) => store.watchers);
  const amHost = me(view)?.isHost ?? false;
  const canSkipRound =
    amHost && (view.phase === 'submitting' || view.phase === 'judging' || view.phase === 'voting');
  const inGame = view.phase !== 'lobby';

  return (
    <header className="flex h-14 shrink-0 items-center justify-between gap-3 border-b border-border pr-2 pl-4 md:h-16 md:px-6">
      <div className="flex min-w-0 items-center gap-3 md:gap-4">
        <Logo className="text-sm min-[400px]:text-base md:text-xl" />
        <div className="flex items-center gap-2 rounded-full border border-border bg-surface whitespace-nowrap px-2.5 py-1 text-xs text-muted md:px-3 md:py-1.5 md:text-[13px]">
          <span className="hidden md:inline">Стая</span>
          <span className="font-bold tracking-[0.12em] text-foreground">{code}</span>
          {info && <span className="md:hidden">· {info}</span>}
          {watchers > 0 && (
            <span
              title={`${watchers} гледат на телевизор`}
              className={info ? 'hidden md:inline' : undefined}
            >
              · 📺 {watchers}
              <span className="hidden md:inline"> гледат</span>
            </span>
          )}
        </div>
      </div>
      {info && <div className="hidden text-sm text-muted md:block">{info}</div>}
      <div className="flex items-center gap-0.5 md:gap-2">
        <PhraseButton />
        <div className="hidden md:block">
          <InviteButton code={code} />
        </div>
        {!inGame && (
          <div className="md:hidden">
            <InviteButton code={code} compact />
          </div>
        )}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              variant="ghost"
              size="icon"
              aria-label="Меню"
              className="md:border md:border-border"
            >
              <Menu className="size-5" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            {inGame && (
              <DropdownMenuItem className="md:hidden" onSelect={() => setInviteOpen(true)}>
                <Link2 className="size-4" />
                Покани
              </DropdownMenuItem>
            )}
            {inGame && (
              <DropdownMenuItem className="lg:hidden" onSelect={() => setPlayersOpen(true)}>
                <Users className="size-4" />
                Играчи и точки
              </DropdownMenuItem>
            )}
            {canSkipRound && (
              <DropdownMenuItem
                onSelect={() => {
                  if (window.confirm('Да пропуснем ли този рунд?'))
                    sendAction({ type: 'skipRound' });
                }}
              >
                <SkipForward className="size-4" />
                Пропусни рунда
              </DropdownMenuItem>
            )}
            <DropdownMenuItem onSelect={openSuggestCard}>
              <SquarePen className="size-4" />
              Предложи карта
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem destructive onSelect={() => leaveRoom(code)}>
              <LogOut className="size-4" />
              Напусни играта
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      <Dialog open={inviteOpen} onOpenChange={setInviteOpen}>
        <DialogContent title="Покани приятели">
          <InvitePanel code={code} />
        </DialogContent>
      </Dialog>
      <Dialog open={playersOpen} onOpenChange={setPlayersOpen}>
        <DialogContent title="Играчи">
          <PlayersList view={view} />
        </DialogContent>
      </Dialog>
    </header>
  );
}
