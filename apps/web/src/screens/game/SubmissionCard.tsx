import type { PlayerView, ResponseCard, SubmissionView } from '@balgarshtina/protocol';
import { AnimatePresence, motion } from 'motion/react';
import type { ReactNode } from 'react';
import { CardBack, ResponseFace } from '@/components/Cards';
import { ReactionBar } from '@/components/ReactionBar';
import { CARD_SPRING, FLIP_SPRING, STACK_SHIFT, stackPose } from '@/lib/card-motion';
import { nicknameOf } from '@/lib/players';
import { cn } from '@/lib/utils';

const FAN_OUT_DELAY = 0.35;

const CARD_SIZE =
  'w-full [--card-h:clamp(7.5rem,24dvh,12rem)] md:w-[clamp(8.5rem,22dvh,11.25rem)] md:[--card-h:clamp(9rem,30dvh,14.5rem)]';

function StackedCard({
  index,
  card,
  revealed,
  footer,
  hint,
  highlighted,
  flipDelay,
}: {
  index: number;
  card: ResponseCard | undefined;
  revealed: boolean;
  footer: ReactNode;
  hint: boolean;
  highlighted: boolean;
  flipDelay: number;
}) {
  return (
    <motion.div
      className="flip-card absolute inset-x-0 top-0 h-(--card-h) rounded-[inherit]"
      style={{ zIndex: index }}
      initial={false}
      animate={{ ...stackPose(index, revealed) }}
      transition={{
        ...FLIP_SPRING,
        delay: revealed && index > 0 ? flipDelay + FAN_OUT_DELAY : 0,
      }}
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
        transition={{ ...FLIP_SPRING, delay: revealed ? flipDelay : 0 }}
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

export function SubmissionCard({
  submission,
  view,
  pick,
  onClick,
  selected,
  selectedTag = 'Твоят избор',
  won,
  dimmed,
  mine,
  interactive,
  canReact,
  faceUp = submission.revealed,
  flipDelay = 0,
  details,
  sizeClassName = CARD_SIZE,
}: {
  submission: SubmissionView;
  view: PlayerView;
  pick: number;
  onClick: () => void;
  selected: boolean;
  selectedTag?: string;
  won: boolean;
  dimmed: boolean;
  mine: boolean;
  interactive: boolean;
  canReact: boolean;
  faceUp?: boolean;
  flipDelay?: number;
  details?: ReactNode;
  /** Width and `--card-h`; the TV passes its own sizes. */
  sizeClassName?: string;
}) {
  const cards = submission.cards ?? [];
  const layers = Math.max(1, submission.revealed ? cards.length : pick);
  const owner = submission.playerId ? nicknameOf(view, submission.playerId) : null;
  const label = submission.revealed ? cards.map((card) => card.text).join(' / ') : 'Скрита карта';
  let tag = '';
  if (won) tag = 'Победител · +1 точка';
  else if (selected) tag = selectedTag;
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
          sizeClassName,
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
            revealed={faceUp}
            flipDelay={flipDelay}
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
      {details}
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
