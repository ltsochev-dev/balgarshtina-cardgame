import type { PlayerView } from '@balgarshtina/protocol';
import { Trophy } from 'lucide-react';
import { motion } from 'motion/react';
import { Avatar } from '@/components/Avatar';
import { PromptCard } from '@/components/Cards';
import { Button } from '@/components/ui/button';
import { sendAction } from '@/game/store';
import { CARD_SPRING } from '@/lib/card-motion';
import { GAME_OVER_REASONS, plural } from '@/lib/messages';
import { me, nicknameOf } from '@/lib/players';
import { cn } from '@/lib/utils';
import { ActionBar, PhaseBody } from './RoundHeading';

function winnersTitle(view: PlayerView): string {
  const winnerIds = view.gameOver?.winnerIds ?? [];
  if (winnerIds.length === 1 && winnerIds[0] === view.playerId) return 'Ти печелиш играта!';
  if (winnerIds.length === 1 && winnerIds[0])
    return `${nicknameOf(view, winnerIds[0])} печели играта!`;
  const names = winnerIds.map((id) => (id === view.playerId ? 'ти' : nicknameOf(view, id)));
  return `Равенство: ${names.join(', ')}`;
}

export function GameOverView({ view }: { view: PlayerView }) {
  const amHost = me(view)?.isHost ?? false;
  const host = view.players.find((player) => player.isHost);
  const winnerIds = new Set(view.gameOver?.winnerIds ?? []);
  const ranked = [...view.players].sort((a, b) => b.score - a.score);
  const round = view.round;
  const lastWin = round?.winner
    ? round.submissions.find((submission) => submission.id === round.winner?.submissionId)
    : undefined;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <PhaseBody>
        <div className="mx-auto flex w-full max-w-xl flex-col gap-4 px-4 py-4 md:gap-5 md:py-6">
          <div className="flex flex-col items-center gap-2 text-center">
            <motion.div
              initial={{ scale: 0.4, rotate: -20, opacity: 0 }}
              animate={{ scale: 1, rotate: 0, opacity: 1 }}
              transition={{ ...CARD_SPRING, delay: 0.1 }}
            >
              <Trophy className="size-8 text-accent md:size-10" />
            </motion.div>
            <h1 className="m-0 font-display text-2xl font-bold md:text-3xl">
              {winnersTitle(view)}
            </h1>
            {view.gameOver && (
              <p className="m-0 text-muted">{GAME_OVER_REASONS[view.gameOver.reason]}</p>
            )}
          </div>

          {round && lastWin?.cards && (
            <div className="flex flex-col items-center gap-2">
              <span className="text-xs font-bold tracking-widest text-muted">
                ПОБЕДНИЯТ ОТГОВОР
              </span>
              <PromptCard
                prompt={round.prompt}
                fills={lastWin.cards.map((card) => card.text)}
                compact
              />
            </div>
          )}

          <ol className="m-0 flex list-none flex-col gap-1.5 p-0">
            {ranked.map((player, index) => {
              const isMe = player.id === view.playerId;
              return (
                <motion.li
                  key={player.id}
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.25, delay: 0.15 + index * 0.05 }}
                  className={cn(
                    'flex items-center gap-3 rounded-2xl px-3 py-2.5',
                    winnerIds.has(player.id)
                      ? 'border border-accent/60 bg-raised'
                      : isMe && 'bg-raised',
                  )}
                >
                  <span className="w-6 text-center font-display font-bold text-muted">
                    {index + 1}
                  </span>
                  <Avatar player={player} isMe={isMe} />
                  <span className="flex-1 truncate font-semibold">
                    {player.nickname}
                    {isMe && <span className="font-normal text-muted"> (ти)</span>}
                  </span>
                  <span className="font-display text-lg font-bold">
                    {plural(player.score, 'точка', 'точки')}
                  </span>
                </motion.li>
              );
            })}
          </ol>
        </div>
      </PhaseBody>
      <ActionBar>
        {amHost ? (
          <Button className="w-full md:w-auto" onClick={() => sendAction({ type: 'playAgain' })}>
            Играй пак
          </Button>
        ) : (
          <p className="m-0 text-center text-muted">
            Чакаме <strong className="text-foreground">{host?.nickname ?? 'домакина'}</strong> да
            пусне нова игра.
          </p>
        )}
      </ActionBar>
    </div>
  );
}
