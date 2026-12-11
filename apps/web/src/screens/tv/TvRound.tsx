import type { PlayerView, RoundView } from '@balgarshtina/protocol';
import { Trophy } from 'lucide-react';
import { LayoutGroup } from 'motion/react';
import { CardPile } from '@/components/CardPile';
import { PromptCard } from '@/components/Cards';
import { type Heading, type TvCardTier, tvCardTier, tvHeading } from '@/lib/tv';
import { voteFlipDelay } from '@/lib/voting';
import { JudgeLine } from '../game/RoundHeading';
import { useRoundWinConfetti } from '../game/RoundResult';
import { SubmissionCard } from '../game/SubmissionCard';
import { useFlipIn, VoteTally } from '../game/VotingView';

const CARD_SIZES: Record<TvCardTier, string> = {
  large: 'w-44 [--card-h:13rem]',
  medium: 'w-36 [--card-h:11rem]',
  small: 'w-28 [--card-h:9rem]',
};

function TvHeading({ view, heading }: { view: PlayerView; heading: Heading }) {
  return (
    <div className="flex shrink-0 flex-col items-center gap-1 px-8 pt-5 text-center">
      {view.round && view.phase !== 'gameOver' && <JudgeLine view={view} round={view.round} />}
      <h1 className="m-0 font-display text-3xl leading-tight font-bold">{heading.title}</h1>
      <div className="min-h-6 truncate text-lg text-muted">{heading.subtitle}</div>
    </div>
  );
}

export function TvSubmitting({ view, round }: { view: PlayerView; round: RoundView }) {
  const answering = view.players.filter((player) => player.inRound).length;
  const submitterIds = view.players
    .filter((player) => player.hasSubmitted)
    .map((player) => player.id);
  return (
    <LayoutGroup>
      <TvHeading view={view} heading={tvHeading(view)} />
      <div className="flex flex-1 items-center justify-center gap-16 px-8 pb-6">
        <PromptCard prompt={round.prompt} tv />
        <CardPile
          submitterIds={submitterIds}
          mine={null}
          count={round.submittedCount}
          total={answering}
        />
      </div>
    </LayoutGroup>
  );
}

/** Judging, voting and the result: the cards flip as the judge flips them, and reactions float up live. */
export function TvTable({ view, round }: { view: PlayerView; round: RoundView }) {
  const voting = view.phase === 'voting';
  const faceUp = useFlipIn(voting);
  const winningSubmissions = new Set(round.winners.map((winner) => winner.submissionId));
  const decided = winningSubmissions.size > 0;
  useRoundWinConfetti(decided);
  const submissions = round.submissions;
  const single = round.winners.length === 1 ? round.winners[0] : undefined;
  const fills =
    submissions
      .find((submission) => submission.id === single?.submissionId)
      ?.cards?.map((card) => card.text) ?? [];
  const size = CARD_SIZES[tvCardTier(submissions.length)];

  return (
    <>
      <TvHeading view={view} heading={tvHeading(view)} />
      <div className="mt-3 flex shrink-0 justify-center px-8">
        <PromptCard prompt={round.prompt} fills={fills} tv className="min-h-0 w-[34rem]" />
      </div>
      <div className="mt-4 flex min-h-0 flex-1 flex-wrap content-start justify-center gap-x-4 gap-y-1 overflow-hidden px-6">
        {submissions.map((submission, index) => (
          <SubmissionCard
            key={submission.id}
            submission={submission}
            view={view}
            pick={round.prompt.pick}
            sizeClassName={size}
            faceUp={(view.settings.mode !== 'vote' || faceUp) && submission.revealed}
            flipDelay={view.settings.mode === 'vote' ? voteFlipDelay(index) : 0}
            selected={false}
            won={winningSubmissions.has(submission.id)}
            dimmed={decided && !winningSubmissions.has(submission.id)}
            mine={false}
            canReact={false}
            interactive={false}
            onClick={() => {}}
            details={
              decided && submission.votes !== undefined ? (
                <VoteTally view={view} submission={submission} />
              ) : undefined
            }
          />
        ))}
      </div>
    </>
  );
}

export function TvGameOver({ view }: { view: PlayerView }) {
  const heading = tvHeading(view);
  return (
    <div className="m-auto flex flex-col items-center gap-3 text-center">
      <Trophy className="size-16 text-accent" />
      <h1 className="m-0 font-display text-5xl font-bold">{heading.title}</h1>
    </div>
  );
}
