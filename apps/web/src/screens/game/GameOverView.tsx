import type { PlayerView } from '@balgarshtina/protocol';
import { Trophy } from 'lucide-react';
import { motion } from 'motion/react';
import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { CARD_SPRING } from '@/lib/card-motion';
import { celebrateGameOver, celebrateWinner } from '@/lib/confetti';
import { gameOverTitle } from '@/lib/game-over';
import { GAME_OVER_REASONS } from '@/lib/messages';
import { ActionBar, PhaseBody } from './RoundHeading';

/** Long enough to see the last pick land before the results cover the table. */
const FINAL_ROUND_PAUSE_MS = 1600;
const WINNER_BURST_DELAY_MS = 450;

export interface ResultsModal {
  open: boolean;
  setOpen: (open: boolean) => void;
}

/**
 * Opens the results when the game ends: at once if the screen opened on a finished game,
 * after a pause if the last round's winner was just picked. Confetti only on the first opening.
 */
export function useResultsModal(view: PlayerView): ResultsModal {
  const over = view.phase === 'gameOver';
  const endedLive = useRef(!over);
  const [open, setOpen] = useState(over);
  const celebrated = useRef(false);
  const iWon = view.gameOver?.winnerIds.includes(view.playerId) ?? false;
  const pickedLastRound = view.round !== null && view.round.winner !== null;

  useEffect(() => {
    if (!over) {
      endedLive.current = true;
      celebrated.current = false;
      setOpen(false);
      return;
    }
    if (!endedLive.current) return;
    endedLive.current = false;
    if (!pickedLastRound) {
      setOpen(true);
      return;
    }
    const timer = setTimeout(() => setOpen(true), FINAL_ROUND_PAUSE_MS);
    return () => clearTimeout(timer);
  }, [over, pickedLastRound]);

  useEffect(() => {
    if (!open || celebrated.current) return;
    celebrated.current = true;
    celebrateGameOver();
    if (!iWon) return;
    const timer = setTimeout(celebrateWinner, WINNER_BURST_DELAY_MS);
    return () => clearTimeout(timer);
  }, [open, iWon]);

  return { open, setOpen };
}

export function ResultsButton({ onClick }: { onClick: () => void }) {
  return (
    <Button className="flex-1 md:flex-none" onClick={onClick}>
      <Trophy className="size-4" />
      Резултати
    </Button>
  );
}

export function GameOverView({
  view,
  onShowResults,
}: {
  view: PlayerView;
  onShowResults: () => void;
}) {
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <PhaseBody>
        <div className="m-auto flex flex-col items-center gap-2 px-4 py-6 text-center">
          <motion.div
            initial={{ scale: 0.4, rotate: -20, opacity: 0 }}
            animate={{ scale: 1, rotate: 0, opacity: 1 }}
            transition={{ ...CARD_SPRING, delay: 0.1 }}
          >
            <Trophy className="size-10 text-accent" />
          </motion.div>
          <h1 className="m-0 font-display text-2xl font-bold md:text-3xl">{gameOverTitle(view)}</h1>
          {view.gameOver && (
            <p className="m-0 text-muted">{GAME_OVER_REASONS[view.gameOver.reason]}</p>
          )}
        </div>
      </PhaseBody>
      <ActionBar>
        <ResultsButton onClick={onShowResults} />
      </ActionBar>
    </div>
  );
}
