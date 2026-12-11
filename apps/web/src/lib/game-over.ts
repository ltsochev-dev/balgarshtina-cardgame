import type { Award, AwardKind, PlayerSummary, PlayerView } from '@balgarshtina/protocol';
import { plural } from './messages';

export interface RankedPlayer {
  player: PlayerSummary;
  place: number;
}

/** Highest score first; tied scores share a place (1, 1, 3). */
export function rankPlayers(players: readonly PlayerSummary[]): RankedPlayer[] {
  const sorted = [...players].sort((a, b) => b.score - a.score);
  return sorted.map((player) => ({
    player,
    place: 1 + sorted.filter((other) => other.score > player.score).length,
  }));
}

/** The top three in podium order (2nd, 1st, 3rd: first in the middle), and everyone else. */
export function podium(players: readonly PlayerSummary[]): {
  steps: (RankedPlayer & { step: 1 | 2 | 3 })[];
  rest: RankedPlayer[];
} {
  const ranked = rankPlayers(players);
  const [first, second, third] = ranked;
  const steps = [
    second && { ...second, step: 2 as const },
    first && { ...first, step: 1 as const },
    third && { ...third, step: 3 as const },
  ].filter((entry) => entry !== undefined);
  return { steps, rest: ranked.slice(3) };
}

export function gameOverTitle(view: PlayerView): string {
  const winnerIds = view.gameOver?.winnerIds ?? [];
  const iWon = winnerIds.includes(view.playerId);
  if (winnerIds.length > 1) return iWon ? 'Равенство! И ти печелиш!' : 'Равенство!';
  if (iWon) return 'Ти печелиш!';
  const winner = view.players.find((player) => player.id === winnerIds[0]);
  return winner ? `${winner.nickname} печели!` : 'Край на играта';
}

export const AWARD_INFO: Record<
  AwardKind,
  { emoji: string; title: string; detail: (count: number) => string }
> = {
  streak: {
    emoji: '⚡',
    title: 'Серия',
    detail: (count) => `${count} поредни рунда`,
  },
  laughs: { emoji: '😂', title: 'Шегаджия', detail: (count) => `${count} × 😂` },
  fire: { emoji: '🔥', title: 'Огън', detail: (count) => `${count} × 🔥` },
  boos: { emoji: '👎', title: 'Най-освиркван', detail: (count) => `${count} × 👎` },
  swaps: {
    emoji: '🔄',
    title: 'Капризен',
    detail: (count) => `смени картите ${count === 1 ? 'веднъж' : `${count} пъти`}`,
  },
  strictJudge: {
    emoji: '⚖️',
    title: 'Строг съдия',
    detail: (count) => `${plural(count, 'избор', 'избора')} против масата`,
  },
};

export function awardWinners(award: Award, myId: string): string {
  const names = award.players.map((player, index) => {
    if (player.id !== myId) return player.nickname;
    return index === 0 ? 'Ти' : 'ти';
  });
  if (names.length <= 1) return names[0] ?? '';
  return `${names.slice(0, -1).join(', ')} и ${names.at(-1)}`;
}
