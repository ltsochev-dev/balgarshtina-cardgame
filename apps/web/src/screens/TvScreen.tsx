import { type PlayerView, WS_CLOSE } from '@balgarshtina/protocol';
import { AnimatePresence, motion } from 'motion/react';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { Logo } from '@/components/Logo';
import { PhraseBubbles } from '@/components/PhraseBubbles';
import { CenteredScreen, MessageScreen, Spinner } from '@/components/Screen';
import { useRoomStore, watchRoom } from '@/game/store';
import { useElementSize } from '@/hooks/use-element-size';
import { useWakeLock } from '@/hooks/use-wake-lock';
import { plural } from '@/lib/messages';
import { roomAddress } from '@/lib/router';
import { stageScale, TV_STAGE } from '@/lib/tv';
import { sceneKey, showsTable } from './GameScreen';
import { GameOverModal } from './game/GameOverModal';
import { useResultsModal } from './game/GameOverView';
import { TvLobby } from './tv/TvLobby';
import { TvGameOver, TvSubmitting, TvTable } from './tv/TvRound';
import { TvScoreboard } from './tv/TvScoreboard';

function Stage({
  children,
  onStage,
}: {
  children: ReactNode;
  onStage: (stage: HTMLElement | null) => void;
}) {
  const outer = useRef<HTMLDivElement>(null);
  const scale = stageScale(useElementSize(outer));
  return (
    <div ref={outer} className="relative h-dvh w-full overflow-hidden">
      <div
        ref={onStage}
        className="absolute top-1/2 left-1/2 flex flex-col overflow-hidden"
        style={{
          width: TV_STAGE.width,
          height: TV_STAGE.height,
          transform: `translate(-50%, -50%) scale(${scale})`,
        }}
      >
        {children}
      </div>
    </div>
  );
}

function TvHeader({ code, view }: { code: string; view: PlayerView }) {
  const round = view.round;
  return (
    <header className="flex h-16 shrink-0 items-center justify-between gap-6 border-b border-border px-8">
      <div className="flex items-center gap-5">
        <Logo className="text-2xl" />
        <span className="rounded-full border border-border bg-surface px-4 py-1.5 text-lg text-muted">
          Стая <strong className="tracking-[0.12em] text-foreground">{code}</strong>
        </span>
        {round && view.phase !== 'lobby' && (
          <span className="text-lg text-muted">
            Рунд <strong className="text-foreground">{round.number}</strong> · игра до{' '}
            <strong className="text-foreground">
              {plural(view.settings.scoreLimit, 'точка', 'точки')}
            </strong>
          </span>
        )}
      </div>
      {view.phase !== 'lobby' && (
        <span className="text-lg text-muted">
          Влез: <strong className="text-foreground">{roomAddress(code)}</strong>
        </span>
      )}
    </header>
  );
}

function Scene({ code, view }: { code: string; view: PlayerView }) {
  const round = view.round;
  const table = showsTable(view);
  if (view.phase === 'lobby') return <TvLobby code={code} view={view} />;
  if (view.phase === 'submitting' && round) return <TvSubmitting view={view} round={round} />;
  if (table && round) return <TvTable key={round.number} view={view} round={round} />;
  if (view.phase === 'gameOver') return <TvGameOver view={view} />;
  return null;
}

function TvTableScreen({ code, view }: { code: string; view: PlayerView }) {
  const [stage, setStage] = useState<HTMLElement | null>(null);
  const results = useResultsModal(view);
  const status = useRoomStore((store) => store.status);
  return (
    <>
      <Stage onStage={setStage}>
        <TvHeader code={code} view={view} />
        <div className="flex min-h-0 flex-1">
          <main className="flex min-w-0 flex-1 flex-col overflow-hidden">
            <AnimatePresence mode="wait" initial={false}>
              <motion.div
                key={sceneKey(view)}
                className="flex min-h-0 flex-1 flex-col"
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, transition: { duration: 0.12 } }}
                transition={{ duration: 0.22, ease: 'easeOut' }}
              >
                <Scene code={code} view={view} />
              </motion.div>
            </AnimatePresence>
          </main>
          <aside className="flex w-80 shrink-0 flex-col border-l border-border px-4 py-5">
            <TvScoreboard view={view} />
          </aside>
        </div>
        {status !== 'open' && (
          <div
            role="status"
            className="absolute inset-x-0 bottom-0 z-40 bg-danger px-4 py-2 text-center font-bold text-background"
          >
            Връзката прекъсна. Свързваме се отново…
          </div>
        )}
      </Stage>
      {view.phase === 'gameOver' && (
        <GameOverModal
          view={view}
          open={results.open}
          onOpenChange={results.setOpen}
          watching
          container={stage}
        />
      )}
      <PhraseBubbles myId={null} large />
    </>
  );
}

/** `/KQZP/tv`: the game on a TV for everyone in the room. A watcher, not a player: no seat, no hand. */
export function TvScreen({ code }: { code: string }) {
  const status = useRoomStore((store) => store.status);
  const closeCode = useRoomStore((store) => store.closeCode);
  const view = useRoomStore((store) => store.view);
  const watching = useRoomStore((store) => store.watching);

  useEffect(() => watchRoom(code), [code]);
  useWakeLock();

  switch (status === 'closed' ? closeCode : null) {
    case WS_CLOSE.ROOM_NOT_FOUND:
    case WS_CLOSE.UNAUTHORIZED:
      return (
        <MessageScreen title={`Няма стая ${code}`} text="Стаята е затворена или кодът е грешен." />
      );
    case WS_CLOSE.ROOM_CLOSED:
      return <MessageScreen title="Стаята беше затворена" />;
    case WS_CLOSE.TOO_MANY_WATCHERS:
      return (
        <MessageScreen
          title="Твърде много екрани"
          text="Тази стая вече се гледа на твърде много телевизори."
        />
      );
    default:
      break;
  }

  if (!view || !watching) {
    return (
      <CenteredScreen>
        <Spinner
          label={
            status === 'reconnecting' ? 'Връзката прекъсна. Свързваме се отново…' : 'Свързване…'
          }
        />
      </CenteredScreen>
    );
  }
  return <TvTableScreen code={code} view={view} />;
}
