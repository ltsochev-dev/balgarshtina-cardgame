import type { CardId, PlayerView, RoundView } from '@balgarshtina/protocol';
import { Check, RefreshCw } from 'lucide-react';
import { LayoutGroup } from 'motion/react';
import { useEffect, useState } from 'react';
import { CardPile } from '@/components/CardPile';
import { PromptCard } from '@/components/Cards';
import { Hand } from '@/components/Hand';
import { Button } from '@/components/ui/button';
import { sendAction } from '@/game/store';
import { handSwapState } from '@/lib/hand-swap';
import { me, waitingLabel } from '@/lib/players';
import { toggleCard } from '@/lib/selection';
import { ActionBar, PhaseBody, RoundHeading } from './RoundHeading';

const RESEND_AFTER_MS = 4000;

function cardsWord(pick: number): string {
  return pick === 1 ? 'картата' : 'картите';
}

export function SubmittingView({ view, round }: { view: PlayerView; round: RoundView }) {
  const self = me(view);
  const [selected, setSelected] = useState<CardId[]>([]);
  const [sending, setSending] = useState(false);
  const pick = round.prompt.pick;

  const isJudge = round.judgeId === view.playerId;
  const submitted = round.mySubmission !== null;
  const canPlay = !isJudge && !submitted && (self?.inRound ?? false);
  const handIds = view.hand.map((card) => card.id).join();

  useEffect(() => {
    setSelected((current) => current.filter((id) => handIds.split(',').includes(id)));
  }, [handIds]);

  useEffect(() => {
    if (!sending) return;
    if (submitted) {
      setSending(false);
      return;
    }
    const timer = setTimeout(() => setSending(false), RESEND_AFTER_MS);
    return () => clearTimeout(timer);
  }, [sending, submitted]);

  const fills = submitted
    ? (round.mySubmission ?? []).map((card) => card.text)
    : selected.flatMap((id) => view.hand.find((card) => card.id === id)?.text ?? []);

  const answering = view.players.filter((player) => player.inRound).length;
  const submitterIds = view.players
    .filter((player) => player.hasSubmitted && player.id !== view.playerId)
    .map((player) => player.id);
  const waiting = waitingLabel(view);

  let title: string;
  if (isJudge) title = 'Чакаме другите да изиграят';
  else if (submitted) title = 'Чакаме останалите…';
  else if (!self?.inRound) title = 'Включваш се от следващия рунд';
  else
    title =
      pick === 1
        ? 'Избери карта, която да изиграеш'
        : `Избери ${pick} карти по реда на празните места`;

  const swap = handSwapState(view);
  const swapHand = () => {
    if (window.confirm('Да сменим ли всичките ти карти с нови срещу 1 точка?')) {
      sendAction({ type: 'swapHand' });
    }
  };

  const play = () => {
    if (selected.length !== pick) return;
    if (sendAction({ type: 'submit', cardIds: selected })) setSending(true);
  };

  return (
    <LayoutGroup>
      <div className="flex min-h-0 flex-1 flex-col">
        <PhaseBody>
          <RoundHeading view={view} round={round} title={title} subtitle={waiting} />

          <div className="mt-2 flex shrink-0 items-center justify-center gap-3.5 px-4 md:mt-4 md:gap-12">
            <PromptCard prompt={round.prompt} fills={fills} />
            <CardPile
              submitterIds={submitterIds}
              mine={round.mySubmission}
              count={round.submittedCount}
              total={answering}
            />
          </div>

          {swap.visible && (
            <div className="flex shrink-0 justify-end px-4 pt-2 md:justify-center">
              <Button
                variant="ghost"
                size="sm"
                className="text-muted"
                disabled={swap.blockedBy !== null || sending}
                onClick={swapHand}
              >
                <RefreshCw className="size-3.5" />
                {swap.blockedBy ? `Смени картите (${swap.blockedBy})` : 'Смени картите (−1 т.)'}
              </Button>
            </div>
          )}

          <Hand
            cards={view.hand}
            selected={canPlay ? selected : []}
            pick={pick}
            disabled={!canPlay || sending}
            onToggle={(cardId) => setSelected((current) => toggleCard(current, cardId, pick))}
          />
        </PhaseBody>

        <ActionBar>
          {canPlay && selected.length === pick && (
            <Button className="flex-1 md:flex-none" disabled={sending} onClick={play}>
              {sending ? 'Изпращаме…' : `Изиграй ${cardsWord(pick)}`}
            </Button>
          )}
          {canPlay && selected.length < pick && (
            <Button variant="quiet" className="flex-1 md:flex-none" disabled>
              {selected.length === 0
                ? 'Докосни карта, за да я избереш'
                : `Избери още ${pick - selected.length}`}
            </Button>
          )}
          {submitted && (
            <div className="flex h-13 items-center gap-2 font-semibold text-success">
              <Check className="size-4.5" strokeWidth={3} />
              {pick === 1 ? 'Картата ти е на масата' : 'Картите ти са на масата'}
            </div>
          )}
          {isJudge && (
            <p className="m-0 text-center text-sm text-muted">
              Ти си съдия. Когато всички изиграят, ще обръщаш картите.
            </p>
          )}
        </ActionBar>
      </div>
    </LayoutGroup>
  );
}
