import type { PlayerView } from '@balgarshtina/protocol';
import type { Viewport } from './card-motion';
import { gameOverTitle } from './game-over';
import { nicknameOf, waitingLabel } from './players';
import { votingState, winnersTitle } from './voting';

/**
 * The TV view is laid out once for a 1280×720 stage and scaled to fit the screen, so it reads the
 * same from the sofa on any TV. The players' components keep their desktop styles inside it.
 */
export const TV_STAGE = { width: 1280, height: 720 } as const;

export function stageScale(viewport: Viewport): number {
  if (viewport.width <= 0 || viewport.height <= 0) return 1;
  return Math.min(viewport.width / TV_STAGE.width, viewport.height / TV_STAGE.height);
}

export type TvCardTier = 'large' | 'medium' | 'small';

/** Smaller cards for bigger tables, so every submission fits on the stage without scrolling. */
export function tvCardTier(count: number): TvCardTier {
  if (count <= 5) return 'large';
  if (count <= 8) return 'medium';
  return 'small';
}

export interface Heading {
  title: string;
  subtitle: string;
}

/** The TV's heading for every phase: what the room is waiting for, told to nobody in particular. */
export function tvHeading(view: PlayerView): Heading {
  const round = view.round;
  if (view.phase === 'lobby' || !round) {
    return view.phase === 'gameOver'
      ? { title: gameOverTitle(view), subtitle: '' }
      : { title: 'Лоби', subtitle: '' };
  }
  const winnerIds = round.winners.map((winner) => winner.playerId);
  if (winnerIds.length > 0) {
    return {
      title: winnersTitle(view, winnerIds),
      subtitle:
        view.settings.mode === 'vote'
          ? 'Всички виждат кой какво е изиграл и кой за кого гласува'
          : 'Всички виждат кой какво е изиграл',
    };
  }
  if (view.phase === 'gameOver') return { title: gameOverTitle(view), subtitle: '' };
  const judgeName = round.judgeId ? nicknameOf(view, round.judgeId) : 'Съдията';
  switch (view.phase) {
    case 'submitting': {
      const answering = view.players.filter((player) => player.inRound).length;
      return {
        title: `Изиграха ${round.submittedCount} от ${answering}`,
        subtitle: waitingLabel(view),
      };
    }
    case 'judging': {
      const revealed = round.submissions.filter((submission) => submission.revealed).length;
      const total = round.submissions.length;
      return revealed === total
        ? { title: `${judgeName} избира победител`, subtitle: `Обърнати ${revealed} от ${total}` }
        : { title: `${judgeName} обръща картите`, subtitle: `Обърнати ${revealed} от ${total}` };
    }
    case 'voting': {
      const { votedCount, voterCount } = votingState(view, round);
      const progress = `Гласуваха ${votedCount} от ${voterCount}`;
      const waiting = waitingLabel(view);
      return {
        title: 'Всички гласуват за най-смешната',
        subtitle: waiting ? `${progress} · ${waiting}` : progress,
      };
    }
    default:
      return { title: '', subtitle: '' };
  }
}
