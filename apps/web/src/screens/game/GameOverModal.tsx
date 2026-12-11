import { type PlayerView, REACTION_KINDS } from '@balgarshtina/protocol';
import { Crown, X } from 'lucide-react';
import { motion } from 'motion/react';
import { Dialog as DialogPrimitive } from 'radix-ui';
import { Avatar } from '@/components/Avatar';
import { PromptCard } from '@/components/Cards';
import { Button } from '@/components/ui/button';
import { sendAction } from '@/game/store';
import { CARD_SPRING } from '@/lib/card-motion';
import {
  AWARD_INFO,
  awardWinners,
  gameOverTitle,
  podium,
  type RankedPlayer,
} from '@/lib/game-over';
import { GAME_OVER_REASONS, plural } from '@/lib/messages';
import { REACTION_EMOJI } from '@/lib/reactions';
import { navigate } from '@/lib/router';
import { cn } from '@/lib/utils';

const STEP_HEIGHT = { 1: 'h-24 md:h-28', 2: 'h-16 md:h-20', 3: 'h-11 md:h-14' } as const;

function SectionLabel({ children }: { children: string }) {
  return (
    <h2 className="m-0 text-center text-xs font-bold tracking-widest text-muted">{children}</h2>
  );
}

function Winners({ view }: { view: PlayerView }) {
  const winners = view.players.filter((player) => view.gameOver?.winnerIds.includes(player.id));
  return (
    <div className="flex flex-wrap justify-center gap-6">
      {winners.map((player, index) => (
        <motion.div
          key={player.id}
          className="flex flex-col items-center gap-1.5"
          initial={{ scale: 0.4, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={{ ...CARD_SPRING, delay: 0.15 + index * 0.1 }}
        >
          <motion.div
            initial={{ y: -14, rotate: -25, opacity: 0 }}
            animate={{ y: 0, rotate: -8, opacity: 1 }}
            transition={{ ...CARD_SPRING, delay: 0.45 + index * 0.1 }}
          >
            <Crown className="size-8 fill-accent text-accent md:size-9" />
          </motion.div>
          <Avatar
            player={player}
            isMe={player.id === view.playerId}
            ring
            className="-mt-2 size-20 text-3xl md:size-24 md:text-4xl"
          />
          <span className="mt-1 max-w-40 truncate font-semibold">{player.nickname}</span>
          <span className="font-display text-xl font-bold text-accent">
            {plural(player.score, 'точка', 'точки')}
          </span>
        </motion.div>
      ))}
    </div>
  );
}

function PodiumStep({
  entry,
  view,
  step,
}: {
  entry: RankedPlayer;
  view: PlayerView;
  step: 1 | 2 | 3;
}) {
  const isMe = entry.player.id === view.playerId;
  const delay = 0.5 + (3 - step) * 0.12;
  return (
    <div className="flex w-24 min-w-0 flex-col items-center gap-1 md:w-28">
      <motion.div
        className="flex min-w-0 flex-col items-center gap-1"
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.25, delay: delay + 0.2 }}
      >
        <Avatar player={entry.player} isMe={isMe} className="size-10" />
        <span className="max-w-full truncate text-sm font-semibold">
          {isMe ? 'Ти' : entry.player.nickname}
        </span>
        <span className="text-xs text-muted">{plural(entry.player.score, 'точка', 'точки')}</span>
      </motion.div>
      <motion.div
        className={cn(
          'flex w-full origin-bottom items-start justify-center rounded-t-xl border border-b-0 border-edge pt-1.5 font-display text-2xl font-bold',
          STEP_HEIGHT[step],
          step === 1 ? 'bg-accent text-on-accent' : 'bg-raised text-foreground',
        )}
        initial={{ scaleY: 0 }}
        animate={{ scaleY: 1 }}
        transition={{ ...CARD_SPRING, delay }}
      >
        {entry.place}
      </motion.div>
    </div>
  );
}

function Standings({ view }: { view: PlayerView }) {
  const { steps, rest } = podium(view.players);
  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-end justify-center gap-1.5 border-b border-edge">
        {steps.map((entry) => (
          <PodiumStep key={entry.player.id} entry={entry} view={view} step={entry.step} />
        ))}
      </div>
      {rest.length > 0 && (
        <ol className="m-0 flex list-none flex-col gap-1.5 p-0">
          {rest.map((entry, index) => {
            const isMe = entry.player.id === view.playerId;
            return (
              <motion.li
                key={entry.player.id}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.25, delay: 0.9 + index * 0.05 }}
                className={cn('flex items-center gap-3 rounded-2xl px-3 py-2', isMe && 'bg-raised')}
              >
                <span className="w-6 text-center font-display font-bold text-muted">
                  {entry.place}
                </span>
                <Avatar player={entry.player} isMe={isMe} className="size-8 text-sm" />
                <span className="flex-1 truncate font-semibold">
                  {entry.player.nickname}
                  {isMe && <span className="font-normal text-muted"> (ти)</span>}
                </span>
                <span className="font-display font-bold">
                  {plural(entry.player.score, 'точка', 'точки')}
                </span>
              </motion.li>
            );
          })}
        </ol>
      )}
    </div>
  );
}

function CardOfTheGame({ view }: { view: PlayerView }) {
  const best = view.gameOver?.cardOfTheGame;
  if (!best) return null;
  const owner = best.player.id === view.playerId ? 'ти' : best.player.nickname;
  const reactions = REACTION_KINDS.filter((kind) => best.reactions[kind] > 0);
  return (
    <section className="flex flex-col items-center gap-2">
      <SectionLabel>КАРТАТА НА ИГРАТА</SectionLabel>
      <PromptCard prompt={best.prompt} fills={best.cards.map((card) => card.text)} compact />
      <p className="m-0 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-sm text-muted">
        <span>
          — {owner}, рунд {best.roundNumber}
        </span>
        <span className="flex gap-2 font-semibold text-foreground">
          {reactions.map((kind) => (
            <span key={kind}>
              {REACTION_EMOJI[kind]} {best.reactions[kind]}
            </span>
          ))}
        </span>
      </p>
    </section>
  );
}

function Awards({ view }: { view: PlayerView }) {
  const awards = view.gameOver?.awards ?? [];
  if (awards.length === 0) return null;
  return (
    <section className="flex flex-col gap-2">
      <SectionLabel>НАГРАДИ</SectionLabel>
      <ul className="m-0 grid list-none grid-cols-2 gap-2 p-0">
        {awards.map((award, index) => {
          const info = AWARD_INFO[award.kind];
          return (
            <motion.li
              key={award.kind}
              className="flex flex-col items-center gap-0.5 rounded-2xl border border-border bg-surface px-2 py-3 text-center"
              initial={{ opacity: 0, scale: 0.85 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ ...CARD_SPRING, delay: 1 + index * 0.08 }}
            >
              <span aria-hidden="true" className="text-2xl">
                {info.emoji}
              </span>
              <span className="font-display text-sm font-bold">{info.title}</span>
              <span className="max-w-full truncate text-sm font-semibold">
                {awardWinners(award, view.playerId)}
              </span>
              <span className="text-xs text-muted">{info.detail(award.count)}</span>
            </motion.li>
          );
        })}
      </ul>
    </section>
  );
}

export function GameOverModal({
  view,
  open,
  onOpenChange,
  watching = false,
  container,
}: {
  view: PlayerView;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The TV: no buttons, and the modal sits on the TV's stage (`container`) so it scales with it. */
  watching?: boolean;
  container?: HTMLElement | null;
}) {
  const amHost = view.players.some((player) => player.id === view.playerId && player.isHost);
  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal container={container}>
        <DialogPrimitive.Overlay asChild>
          <motion.div
            className="fixed inset-0 z-50 bg-black/70"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
          />
        </DialogPrimitive.Overlay>
        <DialogPrimitive.Content
          aria-describedby={undefined}
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            (event.currentTarget as HTMLElement | null)?.focus();
          }}
          className={cn(
            'fixed inset-0 z-50 flex flex-col bg-background outline-none sm:inset-auto sm:top-1/2 sm:left-1/2 sm:max-h-[92dvh] sm:w-full sm:max-w-xl sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-3xl sm:border sm:border-border',
            watching && 'sm:max-h-[94%] sm:max-w-3xl',
          )}
        >
          <DialogPrimitive.Close
            aria-label="Затвори и виж масата"
            className="absolute top-3 right-3 z-10 flex size-11 items-center justify-center rounded-xl text-muted hover:bg-surface"
          >
            <X className="size-5" />
          </DialogPrimitive.Close>
          <div className="flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto px-4 pt-[max(1.25rem,env(safe-area-inset-top))] pb-6 md:px-6">
            <div className="flex flex-col items-center gap-1 px-10 text-center">
              <DialogPrimitive.Title className="m-0 font-display text-2xl font-bold md:text-3xl">
                {gameOverTitle(view)}
              </DialogPrimitive.Title>
              {view.gameOver && (
                <p className="m-0 text-sm text-muted">{GAME_OVER_REASONS[view.gameOver.reason]}</p>
              )}
            </div>
            <Winners view={view} />
            <Standings view={view} />
            <CardOfTheGame view={view} />
            <Awards view={view} />
          </div>
          <div className="flex shrink-0 flex-col gap-2 border-t border-border/60 px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:flex-row sm:justify-center">
            {watching ? (
              <p className="m-0 py-1 text-center text-muted">Чакаме домакина да пусне нова игра…</p>
            ) : amHost ? (
              <Button onClick={() => sendAction({ type: 'playAgain' })}>Играй пак</Button>
            ) : (
              <p className="m-0 py-1 text-center text-sm text-muted">Чакаме домакина…</p>
            )}
            {!watching && (
              <Button variant="outline" onClick={() => navigate('/')}>
                Към началото
              </Button>
            )}
          </div>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
