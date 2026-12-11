import type { PlayerView, RoundView, SubmissionId, SubmissionView } from '@balgarshtina/protocol';
import { useEffect, useState } from 'react';
import { PromptCard } from '@/components/Cards';
import { Button } from '@/components/ui/button';
import { sendAction } from '@/game/store';
import { me, waitingLabel } from '@/lib/players';
import { voteFlipDelay, voterNames, votesLabel, votingState, winnersTitle } from '@/lib/voting';
import { ResultsButton } from './GameOverView';
import { ActionBar, PhaseBody, RoundHeading } from './RoundHeading';
import { NextRoundButton, useRoundWinConfetti } from './RoundResult';
import { SubmissionCard } from './SubmissionCard';

/** Cards arrive face up from the server; opening the vote shows them face down for one frame so they flip in. */
export function useFlipIn(startFaceDown: boolean): boolean {
  const [faceUp, setFaceUp] = useState(!startFaceDown);
  useEffect(() => {
    if (faceUp) return;
    const frame = requestAnimationFrame(() => setFaceUp(true));
    return () => cancelAnimationFrame(frame);
  }, [faceUp]);
  return faceUp;
}

export function VoteTally({ view, submission }: { view: PlayerView; submission: SubmissionView }) {
  const voterIds = submission.voterIds ?? [];
  const names = voterNames(view, voterIds);
  return (
    <div className="flex max-w-full min-w-0 flex-col items-center text-center text-xs leading-tight md:text-[13px]">
      <span className="font-bold text-foreground">{votesLabel(submission.votes ?? 0)}</span>
      <span className="min-h-4 max-w-full truncate text-muted" title={names}>
        {names}
      </span>
    </div>
  );
}

export function VotingView({
  view,
  round,
  onShowResults,
}: {
  view: PlayerView;
  round: RoundView;
  onShowResults: () => void;
}) {
  const voting = view.phase === 'voting';
  const gameOver = view.phase === 'gameOver';
  const faceUp = useFlipIn(voting);
  const [chosen, setChosen] = useState<SubmissionId | null>(null);
  const submissions = round.submissions;
  const status = votingState(view, round);
  const canChoose = voting && status.isVoter && status.myVote === null;
  const chosenId = submissions.some((submission) => submission.id === chosen) ? chosen : null;
  const winnerIds = round.winners.map((winner) => winner.playerId);
  const winningSubmissions = new Set(round.winners.map((winner) => winner.submissionId));
  const decided = winningSubmissions.size > 0;
  useRoundWinConfetti(winnerIds.includes(view.playerId));
  const myCardIds = new Set((round.mySubmission ?? []).map((card) => card.id));

  const singleWinner = round.winners.length === 1 ? round.winners[0] : undefined;
  const fillFrom = decided ? singleWinner?.submissionId : (chosenId ?? status.myVote);
  const fills =
    submissions.find((submission) => submission.id === fillFrom)?.cards?.map((card) => card.text) ??
    [];

  const progress = `Гласуваха ${status.votedCount} от ${status.voterCount}`;
  let title: string;
  let subtitle: string;
  if (decided) {
    title = winnersTitle(view, winnerIds);
    subtitle = 'Всички виждат кой какво е изиграл и кой за кого гласува';
  } else if (canChoose) {
    title = 'Коя е най-смешната?';
    subtitle = 'Избери чужда карта и потвърди · гласовете са тайни до края';
  } else if (status.isVoter) {
    title = 'Гласува! Чакаме останалите…';
    subtitle = waitingLabel(view) || progress;
  } else {
    title = 'Другите гласуват';
    subtitle = progress;
  }

  const amHost = me(view)?.isHost ?? false;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <PhaseBody className="pb-3">
        <RoundHeading view={view} round={round} title={title} subtitle={subtitle} />

        <div className="mt-2 flex shrink-0 justify-center px-4 md:mt-3">
          <PromptCard prompt={round.prompt} fills={fills} compact />
        </div>

        <div className="mt-3 grid grid-cols-2 gap-x-3 gap-y-0.5 px-4 md:mt-4 md:flex md:flex-wrap md:justify-center md:gap-x-5 md:gap-y-1 md:px-6">
          {submissions.map((submission, index) => {
            const mine = (submission.cards ?? []).some((card) => myCardIds.has(card.id));
            const myChoice = canChoose ? chosenId : voting ? status.myVote : null;
            return (
              <SubmissionCard
                key={submission.id}
                submission={submission}
                view={view}
                pick={round.prompt.pick}
                faceUp={faceUp && submission.revealed}
                flipDelay={voteFlipDelay(index)}
                selected={myChoice === submission.id}
                selectedTag={canChoose ? 'Твоят избор' : 'Твоят глас'}
                won={winningSubmissions.has(submission.id)}
                dimmed={decided && !winningSubmissions.has(submission.id)}
                mine={mine}
                canReact={!mine && !gameOver}
                interactive={canChoose && !mine}
                onClick={() =>
                  setChosen((current) => (current === submission.id ? null : submission.id))
                }
                details={
                  decided && submission.votes !== undefined ? (
                    <VoteTally view={view} submission={submission} />
                  ) : undefined
                }
              />
            );
          })}
        </div>
      </PhaseBody>

      <ActionBar>
        {canChoose && (
          <Button
            className="flex-1 md:flex-none"
            disabled={chosenId === null}
            onClick={() => chosenId && sendAction({ type: 'vote', submissionId: chosenId })}
          >
            {chosenId === null ? 'Избери карта' : 'Гласувай за тази'}
          </Button>
        )}
        {voting && !canChoose && <p className="m-0 text-sm text-muted">{progress}</p>}
        {gameOver && <ResultsButton onClick={onShowResults} />}
        {!voting && !gameOver && amHost && <NextRoundButton autoAdvance />}
        {!voting && !gameOver && !amHost && (
          <p className="m-0 text-sm text-muted">Чакаме домакина да пусне следващия рунд.</p>
        )}
      </ActionBar>
    </div>
  );
}
