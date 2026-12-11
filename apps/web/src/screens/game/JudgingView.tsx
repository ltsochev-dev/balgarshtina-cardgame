import type { PlayerView, RoundView, SubmissionId, SubmissionView } from '@balgarshtina/protocol';
import { useState } from 'react';
import { PromptCard } from '@/components/Cards';
import { Button } from '@/components/ui/button';
import { sendAction } from '@/game/store';
import { me, nicknameOf } from '@/lib/players';
import { ResultsButton } from './GameOverView';
import { ActionBar, PhaseBody, RoundHeading } from './RoundHeading';
import { NextRoundButton, useRoundWinConfetti } from './RoundResult';
import { SubmissionCard } from './SubmissionCard';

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
  const winner = round.winners[0] ?? null;
  useRoundWinConfetti(winner?.playerId === view.playerId);
  const isJudge = round.judgeId === view.playerId;
  const judging = view.phase === 'judging';
  const submissions = round.submissions;
  const revealedCount = submissions.filter((submission) => submission.revealed).length;
  const allRevealed = revealedCount === submissions.length;
  const myCardIds = new Set((round.mySubmission ?? []).map((card) => card.id));

  const fillFrom = winner?.submissionId ?? (isJudge ? chosen : null);
  const fills =
    submissions.find((submission) => submission.id === fillFrom)?.cards?.map((card) => card.text) ??
    [];

  const judgeName = round.judgeId ? nicknameOf(view, round.judgeId) : 'Съдията';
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
