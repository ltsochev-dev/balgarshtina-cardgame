import { DEFAULT_SETTINGS, type PlayerSummary, type PlayerView } from '@balgarshtina/protocol';
import { describe, expect, it } from 'vitest';
import { AWARD_INFO, awardWinners, gameOverTitle, podium, rankPlayers } from './game-over';

const player = (id: string, score: number): PlayerSummary => ({
  id,
  nickname: `Играч ${id}`,
  score,
  online: true,
  isHost: false,
  isJudge: false,
  inRound: false,
  hasSubmitted: false,
  hasVoted: false,
  swappedThisRound: false,
  handCount: 0,
});

function overView(winnerIds: string[], playerId = 'a'): PlayerView {
  return {
    playerId,
    phase: 'gameOver',
    settings: DEFAULT_SETTINGS,
    players: [player('a', 3), player('b', 3), player('c', 1)],
    hand: [],
    round: null,
    gameOver: { reason: 'scoreLimit', winnerIds, awards: [], cardOfTheGame: null },
  };
}

const places = (players: PlayerSummary[]) =>
  rankPlayers(players).map(({ player, place }) => [player.id, place]);

describe('rankPlayers', () => {
  it('sorts by score and lets ties share a place', () => {
    expect(places([player('a', 1), player('b', 5), player('c', 5), player('d', 0)])).toEqual([
      ['b', 1],
      ['c', 1],
      ['a', 3],
      ['d', 4],
    ]);
  });
});

describe('podium', () => {
  it('puts first in the middle, and the rest below', () => {
    const { steps, rest } = podium([1, 4, 2, 3, 0].map((score, i) => player(`p${i}`, score)));
    expect(steps.map((entry) => [entry.player.id, entry.step])).toEqual([
      ['p3', 2],
      ['p1', 1],
      ['p2', 3],
    ]);
    expect(rest.map((entry) => entry.player.id)).toEqual(['p0', 'p4']);
  });

  it('leaves empty steps out when fewer than three players are left', () => {
    const { steps, rest } = podium([player('a', 2), player('b', 1)]);
    expect(steps.map((entry) => entry.step)).toEqual([2, 1]);
    expect(rest).toEqual([]);
    expect(podium([player('a', 2)]).steps.map((entry) => entry.step)).toEqual([1]);
  });
});

describe('gameOverTitle', () => {
  it('speaks to the winner, names someone else, and calls a tie', () => {
    expect(gameOverTitle(overView(['a']))).toBe('Ти печелиш!');
    expect(gameOverTitle(overView(['b']))).toBe('Играч b печели!');
    expect(gameOverTitle(overView(['a', 'b']))).toBe('Равенство! И ти печелиш!');
    expect(gameOverTitle(overView(['a', 'b'], 'c'))).toBe('Равенство!');
  });
});

describe('awards', () => {
  const award = (ids: string[]) => ({
    kind: 'laughs' as const,
    players: ids.map((id) => ({ id, nickname: `Играч ${id}` })),
    count: 2,
  });

  it('lists tied winners and calls the viewer "ти"', () => {
    expect(awardWinners(award(['b']), 'a')).toBe('Играч b');
    expect(awardWinners(award(['a']), 'a')).toBe('Ти');
    expect(awardWinners(award(['b', 'a', 'c']), 'a')).toBe('Играч b, ти и Играч c');
  });

  it('describes the number behind each award', () => {
    expect(AWARD_INFO.streak.detail(3)).toBe('3 поредни рунда');
    expect(AWARD_INFO.swaps.detail(1)).toBe('смени картите веднъж');
    expect(AWARD_INFO.swaps.detail(2)).toBe('смени картите 2 пъти');
    expect(AWARD_INFO.strictJudge.detail(1)).toBe('1 избор против масата');
  });
});
