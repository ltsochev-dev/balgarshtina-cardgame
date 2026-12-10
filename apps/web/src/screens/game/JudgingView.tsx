import type { PlayerView, RoundView, SubmissionId, SubmissionView } from '@balgarshtina/protocol';
import { useState } from 'react';
import { CardBack, PromptCard, ResponseFace } from '@/components/Cards';
import { Button } from '@/components/ui/button';
import { sendAction } from '@/game/store';
import { me, nicknameOf } from '@/lib/players';
import { cn } from '@/lib/utils';
import { ActionBar, RoundHeading } from './RoundHeading';

function SubmissionCard({
  submission,
  view,
  onClick,
  selected,
  won,
  mine,
  interactive,
}: {
  submission: SubmissionView;
  view: PlayerView;
  onClick: () => void;
  selected: boolean;
  won: boolean;
  mine: boolean;
  interactive: boolean;
}) {
  const cards = submission.cards ?? [];
  const owner = submission.playerId ? nicknameOf(view, submission.playerId) : null;
  const label = submission.revealed ? cards.map((card) => card.text).join(' / ') : 'Скрита карта';
  let tag = '';
  if (won) tag = 'Победител · +1 точка';
  else if (selected) tag = 'Твоят избор';
  else if (mine) tag = 'Твоята карта';

  return (
    <div className="flex flex-col items-center gap-2.5">
      <button
        type="button"
        onClick={onClick}
        disabled={!interactive}
        aria-label={interactive && !submission.revealed ? 'Скрита карта — обърни' : label}
        aria-pressed={selected}
        className={cn(
          'flip-card h-48 w-full rounded-xl border-none bg-transparent p-0 text-inherit transition-[transform,box-shadow] duration-250 md:h-58 md:w-45 md:rounded-2xl',
          selected || won
            ? '-translate-y-2.5 shadow-[0_0_0_4px_var(--color-accent),0_20px_36px_rgba(0,0,0,.5)]'
            : 'shadow-[0_10px_24px_rgba(0,0,0,.35)]',
        )}
      >
        <div
          className="flip-card-inner rounded-[inherit]"
          style={{ transform: `rotateY(${submission.revealed ? 180 : 0}deg)` }}
        >
          <div className="flip-card-face">
            <CardBack>
              {interactive && (
                <span className="px-2 text-center text-xs font-semibold text-muted md:text-[13px]">
                  Натисни, за да обърнеш
                </span>
              )}
            </CardBack>
          </div>
          <div className="flip-card-face flip-card-front">
            <ResponseFace
              cards={cards}
              footer={
                owner ? (
                  <span className="text-[13px] font-bold text-[#4A4752]">— {owner}</span>
                ) : undefined
              }
            />
          </div>
        </div>
      </button>
      <div
        className={cn(
          'h-5 text-[13px] font-bold',
          mine && !won && !selected ? 'text-muted' : 'text-accent',
        )}
      >
        {tag}
      </div>
    </div>
  );
}

export function JudgingView({ view, round }: { view: PlayerView; round: RoundView }) {
  const [chosen, setChosen] = useState<SubmissionId | null>(null);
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
    <div className="flex flex-1 flex-col">
      <RoundHeading view={view} round={round} title={title} subtitle={subtitle} />

      <div className="mt-4 flex justify-center px-4 md:mt-6">
        <PromptCard prompt={round.prompt} fills={fills} compact />
      </div>

      <div className="mt-6 grid grid-cols-2 gap-x-3 gap-y-1 px-4 md:mt-7 md:flex md:flex-wrap md:justify-center md:gap-5 md:px-6">
        {submissions.map((submission) => {
          const mine = (submission.cards ?? []).some((card) => myCardIds.has(card.id));
          return (
            <SubmissionCard
              key={submission.id}
              submission={submission}
              view={view}
              selected={isJudge && judging && chosen === submission.id}
              won={winner?.submissionId === submission.id}
              mine={mine}
              interactive={isJudge && judging && (!submission.revealed || allRevealed)}
              onClick={() => onCardClick(submission)}
            />
          );
        })}
      </div>

      <div className="mt-auto pt-4">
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
          {!judging && canAdvance && (
            <Button
              variant="outline"
              className="flex-1 border-foreground md:flex-none"
              onClick={() => sendAction({ type: 'nextRound' })}
            >
              Следващ рунд
            </Button>
          )}
          {!judging && !canAdvance && (
            <p className="m-0 text-sm text-muted">Чакаме {judgeName} да пусне следващия рунд.</p>
          )}
        </ActionBar>
      </div>
    </div>
  );
}
