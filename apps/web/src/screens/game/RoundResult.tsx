import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { sendAction } from '@/game/store';
import { celebrateRoundWin } from '@/lib/confetti';

const AUTO_NEXT_ROUND_SECONDS = 10;

export function NextRoundButton({ autoAdvance }: { autoAdvance: boolean }) {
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

/** Confetti when you win a round live, not when a screen loads a round you had already won. */
export function useRoundWinConfetti(iWon: boolean): void {
  const previous = useRef(iWon);
  useEffect(() => {
    if (!previous.current && iWon) celebrateRoundWin();
    previous.current = iWon;
  }, [iWon]);
}
