import {
  REACTION_KINDS,
  type ReactionKind,
  type SubmissionId,
  type SubmissionReactions,
} from '@balgarshtina/protocol';
import { Plus, X } from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { useEffect, useRef, useState } from 'react';
import { sendAction } from '@/game/store';
import { useIsDesktop } from '@/hooks/use-media-query';
import { REACTION_EMOJI, REACTION_LABELS, reactionsAddedByOthers } from '@/lib/reactions';
import { cn } from '@/lib/utils';

interface Floater {
  id: number;
  kind: ReactionKind;
  drift: number;
}

let nextFloaterId = 0;

function useFloaters(reactions: SubmissionReactions): Floater[] {
  const reducedMotion = useReducedMotion();
  const previous = useRef(reactions);
  const [floaters, setFloaters] = useState<Floater[]>([]);
  useEffect(() => {
    const added = reactionsAddedByOthers(previous.current, reactions);
    previous.current = reactions;
    if (reducedMotion || added.length === 0) return;
    const fresh = added.map((kind) => {
      nextFloaterId += 1;
      return { id: nextFloaterId, kind, drift: (nextFloaterId % 5) * 8 - 16 };
    });
    setFloaters((current) => [...current, ...fresh]);
    const timer = setTimeout(() => {
      const ids = new Set(fresh.map((floater) => floater.id));
      setFloaters((current) => current.filter((floater) => !ids.has(floater.id)));
    }, 1200);
    return () => clearTimeout(timer);
  }, [reactions, reducedMotion]);
  return floaters;
}

function ReactionButton({
  kind,
  count,
  mine,
  disabled,
  onClick,
}: {
  kind: ReactionKind;
  count: number;
  mine: boolean;
  disabled: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      aria-pressed={mine}
      aria-label={`${REACTION_LABELS[kind]}: ${count}`}
      onClick={onClick}
      className={cn(
        'flex h-7 items-center gap-1 rounded-full border px-1.5 text-sm leading-none transition-colors md:h-8 md:px-2',
        mine ? 'border-accent bg-accent/15' : 'border-border/60 bg-surface',
        !disabled && 'hover:border-accent',
        disabled && 'cursor-default',
      )}
    >
      <span aria-hidden="true">{REACTION_EMOJI[kind]}</span>
      {count > 0 && (
        <motion.span
          key={count}
          className="text-xs font-bold tabular-nums"
          initial={{ scale: 1.7 }}
          animate={{ scale: 1 }}
          transition={{ type: 'spring', stiffness: 500, damping: 18 }}
        >
          {count}
        </motion.span>
      )}
    </button>
  );
}

/** Reactions under a revealed card: anonymous counts, and the viewer's own highlighted. */
export function ReactionBar({
  submissionId,
  reactions,
  canReact,
}: {
  submissionId: SubmissionId;
  reactions: SubmissionReactions;
  canReact: boolean;
}) {
  const isDesktop = useIsDesktop();
  const [open, setOpen] = useState(false);
  const floaters = useFloaters(reactions);
  const react = (reaction: ReactionKind) => sendAction({ type: 'react', submissionId, reaction });

  const expanded = canReact && (isDesktop || open);
  const shown = expanded
    ? REACTION_KINDS
    : REACTION_KINDS.filter((kind) => reactions.counts[kind] > 0);

  return (
    <div className="relative flex min-h-7 flex-wrap items-center justify-center gap-1 md:min-h-8">
      {shown.map((kind) => (
        <ReactionButton
          key={kind}
          kind={kind}
          count={reactions.counts[kind]}
          mine={reactions.mine.includes(kind)}
          disabled={!canReact}
          onClick={() => react(kind)}
        />
      ))}
      {canReact && !isDesktop && (
        <button
          type="button"
          aria-label={open ? 'Скрий реакциите' : 'Реагирай'}
          aria-expanded={open}
          onClick={() => setOpen((current) => !current)}
          className="flex size-7 items-center justify-center rounded-full border border-border/60 bg-surface text-muted"
        >
          {open ? <X className="size-3.5" /> : <Plus className="size-3.5" />}
        </button>
      )}
      <AnimatePresence>
        {floaters.map((floater) => (
          <motion.span
            key={floater.id}
            aria-hidden="true"
            className="pointer-events-none absolute bottom-full left-1/2 text-2xl"
            initial={{ opacity: 0, y: 0, x: floater.drift, scale: 0.6 }}
            animate={{ opacity: [0, 1, 1, 0], y: -90, scale: 1.2 }}
            transition={{ duration: 1.1, ease: 'easeOut' }}
          >
            {REACTION_EMOJI[floater.kind]}
          </motion.span>
        ))}
      </AnimatePresence>
    </div>
  );
}
