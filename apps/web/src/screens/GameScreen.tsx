import type { PlayerView } from '@balgarshtina/protocol';
import { Check } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { Avatar } from '@/components/Avatar';
import { PlayersList } from '@/components/PlayersList';
import { RoomHeader } from '@/components/RoomHeader';
import { plural } from '@/lib/messages';
import { isDoneThisPhase } from '@/lib/players';
import { cn } from '@/lib/utils';
import { GameOverModal } from './game/GameOverModal';
import { GameOverView, useResultsModal } from './game/GameOverView';
import { JudgingView } from './game/JudgingView';
import { SubmittingView } from './game/SubmittingView';
import { VotingView } from './game/VotingView';

function AvatarStrip({ view }: { view: PlayerView }) {
  return (
    <ul className="m-0 flex shrink-0 list-none gap-2.5 overflow-x-auto px-4 pt-2.5 pb-1.5 lg:hidden">
      {view.players.map((player) => {
        const isMe = player.id === view.playerId;
        return (
          <li key={player.id} className="flex w-12 shrink-0 flex-col items-center gap-1">
            <div className="relative">
              <Avatar
                player={player}
                isMe={isMe}
                ring={player.isJudge}
                className="size-9 text-sm"
              />
              <span className="absolute -right-1.5 -bottom-1 flex h-5 min-w-5 items-center justify-center rounded-full border-[1.5px] border-edge bg-background px-1 text-[11px] font-bold">
                {player.score}
              </span>
              {isDoneThisPhase(view, player) && (
                <span
                  role="img"
                  aria-label={view.phase === 'voting' ? 'гласува' : 'изигра'}
                  className="absolute -top-1 -right-1.5 flex size-4.5 items-center justify-center rounded-full bg-success"
                >
                  <Check className="size-3 text-background" strokeWidth={3.5} />
                </span>
              )}
            </div>
            <span
              className={cn(
                'max-w-12 truncate text-[10px] font-semibold',
                player.isJudge ? 'text-accent' : isMe ? 'text-foreground' : 'text-muted',
              )}
            >
              {isMe ? 'Ти' : player.nickname}
            </span>
          </li>
        );
      })}
    </ul>
  );
}

export function showsTable(view: PlayerView): boolean {
  if (view.phase === 'gameOver') return (view.round?.winners.length ?? 0) > 0;
  return view.phase === 'judging' || view.phase === 'voting' || view.phase === 'roundResult';
}

export function sceneKey(view: PlayerView): string {
  const round = view.round?.number ?? 0;
  if (showsTable(view)) return `table-${round}`;
  return `${view.phase}-${round}`;
}

export function GameScreen({ code, view }: { code: string; view: PlayerView }) {
  const round = view.round;
  const results = useResultsModal(view);
  const showResults = () => results.setOpen(true);
  const tableShowsLastRound = showsTable(view);
  const RoundTable = view.settings.mode === 'vote' ? VotingView : JudgingView;
  const info = round ? (
    <>
      Рунд <strong className="text-foreground">{round.number}</strong>
      <span className="hidden md:inline">
        {' '}
        · игра до{' '}
        <strong className="text-foreground">
          {plural(view.settings.scoreLimit, 'точка', 'точки')}
        </strong>
      </span>
    </>
  ) : undefined;

  return (
    <div className="flex h-dvh flex-col overflow-hidden">
      <RoomHeader code={code} view={view} info={info} />
      <div className="flex min-h-0 flex-1">
        <aside className="hidden w-76 shrink-0 overflow-y-auto border-r border-border px-4 py-6 lg:block">
          <PlayersList view={view} />
        </aside>
        <main className="flex min-w-0 flex-1 flex-col overflow-hidden">
          <AvatarStrip view={view} />
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={sceneKey(view)}
              className="flex min-h-0 flex-1 flex-col"
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, transition: { duration: 0.12 } }}
              transition={{ duration: 0.22, ease: 'easeOut' }}
            >
              {view.phase === 'submitting' && round && (
                <SubmittingView key={round.number} view={view} round={round} />
              )}
              {tableShowsLastRound && round && (
                <RoundTable
                  key={round.number}
                  view={view}
                  round={round}
                  onShowResults={showResults}
                />
              )}
              {view.phase === 'gameOver' && !tableShowsLastRound && (
                <GameOverView view={view} onShowResults={showResults} />
              )}
            </motion.div>
          </AnimatePresence>
        </main>
      </div>
      {view.phase === 'gameOver' && (
        <GameOverModal view={view} open={results.open} onOpenChange={results.setOpen} />
      )}
    </div>
  );
}
