import type {
  PlayerView,
  ResponseCard,
  RoundView,
  SubmissionId,
  SubmissionView,
} from '@balgarshtina/protocol';
import { AnimatePresence, motion } from 'motion/react';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { CardBack, PromptCard, ResponseFace } from '@/components/Cards';
import { ReactionBar } from '@/components/ReactionBar';
import { Button } from '@/components/ui/button';
import { sendAction } from '@/game/store';
import { CARD_SPRING, FLIP_SPRING, STACK_SHIFT, stackPose } from '@/lib/card-motion';
import { celebrateRoundWin } from '@/lib/confetti';
import { me, nicknameOf } from '@/lib/players';
import { cn } from '@/lib/utils';
import { ResultsButton } from './GameOverView';
import { ActionBar, PhaseBody, RoundHeading } from './RoundHeading';

const FAN_OUT_DELAY = 0.35;

const AUTO_NEXT_ROUND_SECONDS = 10;

const CARD_SIZE =
  'w-full [--card-h:clamp(7.5rem,24dvh,12rem)] md:w-[clamp(8.5rem,22dvh,11.25rem)] md:[--card-h:clamp(9rem,30dvh,14.5rem)]';

function StackedCard({
  index,
  card,
  revealed,
  footer,
  hint,
  highlighted,
}: {
  index: number;
  card: ResponseCard | undefined;
  revealed: boolean;
  footer: ReactNode;
  hint: boolean;
  highlighted: boolean;
}) {
  return (
    <motion.div
      className="flip-card absolute inset-x-0 top-0 h-(--card-h) rounded-[inherit]"
      style={{ zIndex: index }}
      initial={false}
      animate={{ ...stackPose(index, revealed) }}
      transition={{ ...FLIP_SPRING, delay: revealed && index > 0 ? FAN_OUT_DELAY : 0 }}
    >
      <motion.div
        className={cn(
          'flip-card-inner rounded-[inherit]',
          highlighted
            ? 'shadow-[0_0_0_4px_var(--color-accent),0_20px_36px_rgba(0,0,0,.5)]'
            : 'shadow-[0_10px_24px_rgba(0,0,0,.35)]',
        )}
        initial={false}
        animate={{ rotateY: revealed ? 180 : 0 }}
        transition={FLIP_SPRING}
      >
        <div className="flip-card-face">
          <CardBack>
            {hint && (
              <span className="px-2 text-center text-xs font-semibold text-muted md:text-[13px]">
                Натисни, за да обърнеш
              </span>
            )}
          </CardBack>
        </div>
        <div className="flip-card-face flip-card-front">
          <ResponseFace cards={card ? [card] : []} footer={footer} />
        </div>
      </motion.div>
    </motion.div>
  );
}

function SubmissionCard({
  submission,
  view,
  pick,
  onClick,
  selected,
  won,
  dimmed,
  mine,
  interactive,
  canReact,
}: {
  submission: SubmissionView;
  view: PlayerView;
  pick: number;
  onClick: () => void;
  selected: boolean;
  won: boolean;
  dimmed: boolean;
  mine: boolean;
  interactive: boolean;
  canReact: boolean;
}) {
  const cards = submission.cards ?? [];
  const layers = Math.max(1, submission.revealed ? cards.length : pick);
  const owner = submission.playerId ? nicknameOf(view, submission.playerId) : null;
  const label = submission.revealed ? cards.map((card) => card.text).join(' / ') : 'Скрита карта';
  let tag = '';
  if (won) tag = 'Победител · +1 точка';
  else if (selected) tag = 'Твоят избор';
  else if (mine) tag = 'Твоята карта';

  return (
    <div className="flex flex-col items-center gap-1">
      <motion.button
        type="button"
        onClick={onClick}
        disabled={!interactive}
        aria-label={interactive && !submission.revealed ? 'Скрита карта — обърни' : label}
        aria-pressed={selected}
        className={cn(
          'relative block rounded-xl border-none bg-transparent p-0 text-inherit md:rounded-2xl',
          CARD_SIZE,
        )}
        style={{ height: `calc(var(--card-h) * ${1 + STACK_SHIFT * (layers - 1)})` }}
        initial={false}
        animate={{
          y: selected || won ? -10 : 0,
          scale: won ? 1.05 : 1,
          opacity: dimmed ? 0.55 : 1,
        }}
        transition={CARD_SPRING}
      >
        {Array.from({ length: layers }, (_, index) => (
          <StackedCard
            // biome-ignore lint/suspicious/noArrayIndexKey: a stack's cards are its positions; face-down cards have no ids yet
            key={index}
            index={index}
            card={cards[index]}
            revealed={submission.revealed}
            hint={index === layers - 1 && interactive && !submission.revealed}
            highlighted={selected || won}
            footer={
              index === layers - 1 && owner ? (
                <span className="text-[13px] font-bold text-[#4A4752]">— {owner}</span>
              ) : undefined
            }
          />
        ))}
      </motion.button>
      <div className="h-4.5 text-xs font-bold md:text-[13px]">
        <AnimatePresence mode="wait" initial={false}>
          {tag && (
            <motion.span
              key={tag}
              className={cn('block', mine && !won && !selected ? 'text-muted' : 'text-accent')}
              initial={{ opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.18 }}
            >
              {tag}
            </motion.span>
          )}
        </AnimatePresence>
      </div>
      {submission.revealed && (
        <ReactionBar
          submissionId={submission.id}
          reactions={submission.reactions}
          canReact={canReact}
        />
      )}
    </div>
  );
}

function NextRoundButton({ autoAdvance }: { autoAdvance: boolean }) {
  const [secondsLeft, setSecondsLeft] = useState(AUTO_NEXT_ROUND_SECONDS);

  useEffect(() => {
    if (!autoAdvance) return;
    const deadline = Date.now() + AUTO_NEXT_ROUND_SECONDS * 1000;
    const timer = setInterval(() => {
      const left = Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
      setSecondsLeft(left);
      if (left === 0) {
        clearInterval(timer);
        sendAction({ type: 'nextRound' });
      }
    }, 250);
    return () => clearInterval(timer);
  }, [autoAdvance]);

  return (
    <Button
      variant="outline"
      className="flex-1 border-foreground md:flex-none"
      onClick={() => sendAction({ type: 'nextRound' })}
    >
      {autoAdvance ? `Следващ рунд (${secondsLeft})` : 'Следващ рунд'}
    </Button>
  );
}

function useRoundWinConfetti(winnerId: string | null, myId: string): void {
  const previous = useRef(winnerId);
  useEffect(() => {
    if (previous.current === null && winnerId === myId) celebrateRoundWin();
    previous.current = winnerId;
  }, [winnerId, myId]);
}

export function JudgingView({
  view,
  round,
  onShowResults,
}: {
  view: PlayerView;
  round: RoundView;
  onShowResults: () => void;
}) {
  const [chosen, setChosen] = useState<SubmissionId | null>(null);
  const gameOver = view.phase === 'gameOver';
  useRoundWinConfetti(round.winner?.playerId ?? null, view.playerId);
  const isJudge = round.judgeId === view.playerId;
  const judging = view.phase === 'judging';
  const submissions = round.submissions;
  const revealedCount = submissions.filter((submission) => submission.revealed).length;
  const allRevealed = revealedCount === submissions.length;
  const winner = round.winner;
  const myCardIds = new Set((round.mySubmission ?? []).map((card) => card.id));

  const fillFrom = winner?.submissionId ?? (isJudge ? chosen : null);
  const fills =
    submissions.find((submission) => submission.id === fillFrom)?.cards?.map((card) => card.text) ??
    [];

  const judgeName = nicknameOf(view, round.judgeId);
  let title: string;
  let subtitle: string;
  if (winner) {
    title =
      winner.playerId === view.playerId
        ? 'Ти печелиш рунда!'
        : `${nicknameOf(view, winner.playerId)} печели рунда!`;
    subtitle = 'Всички виждат кой какво е изиграл';
  } else if (isJudge) {
    title = allRevealed ? 'Коя е най-смешната?' : 'Обърни картите една по една';
    subtitle = allRevealed
      ? 'Избери карта и потвърди'
      : `Обърнати ${revealedCount} от ${submissions.length} · картите са анонимни до избора`;
  } else {
    title = allRevealed ? `${judgeName} избира победител` : `${judgeName} обръща картите`;
    subtitle = `Обърнати ${revealedCount} от ${submissions.length}`;
  }

  const onCardClick = (submission: SubmissionView) => {
    if (!isJudge || !judging) return;
    if (!submission.revealed) {
      sendAction({ type: 'reveal', submissionId: submission.id });
    } else if (allRevealed) {
      setChosen((current) => (current === submission.id ? null : submission.id));
    }
  };

  const canAdvance = (me(view)?.isHost ?? false) || isJudge;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <PhaseBody className="pb-3">
        <RoundHeading view={view} round={round} title={title} subtitle={subtitle} />

        <div className="mt-2 flex shrink-0 justify-center px-4 md:mt-3">
          <PromptCard prompt={round.prompt} fills={fills} compact />
        </div>

        <div className="mt-3 grid grid-cols-2 gap-x-3 gap-y-0.5 px-4 md:mt-4 md:flex md:flex-wrap md:justify-center md:gap-x-5 md:gap-y-1 md:px-6">
          {submissions.map((submission) => {
            const mine = (submission.cards ?? []).some((card) => myCardIds.has(card.id));
            return (
              <SubmissionCard
                key={submission.id}
                submission={submission}
                view={view}
                pick={round.prompt.pick}
                dimmed={winner !== null && winner.submissionId !== submission.id}
                selected={isJudge && judging && chosen === submission.id}
                won={winner?.submissionId === submission.id}
                mine={mine}
                canReact={!mine && !gameOver}
                interactive={isJudge && judging && (!submission.revealed || allRevealed)}
                onClick={() => onCardClick(submission)}
              />
            );
          })}
        </div>
      </PhaseBody>

      <ActionBar>
        {judging && isJudge && (
          <Button
            className="flex-1 md:flex-none"
            disabled={!allRevealed || chosen === null}
            onClick={() => chosen && sendAction({ type: 'pick', submissionId: chosen })}
          >
            {!allRevealed
              ? 'Първо обърни всички карти'
              : chosen === null
                ? 'Избери карта'
                : 'Тази карта печели'}
          </Button>
        )}
        {gameOver && <ResultsButton onClick={onShowResults} />}
        {!judging && !gameOver && canAdvance && <NextRoundButton autoAdvance={isJudge} />}
        {!judging && !gameOver && !canAdvance && (
          <p className="m-0 text-sm text-muted">Чакаме {judgeName} да пусне следващия рунд.</p>
        )}
      </ActionBar>
    </div>
  );
}
