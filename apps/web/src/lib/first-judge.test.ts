import type { FirstJudge, PlayerSummary } from '@balgarshtina/protocol';
import { describe, expect, it } from 'vitest';
import {
  firstJudgeLabel,
  firstJudgeOptions,
  firstJudgeValue,
  parseFirstJudge,
} from './first-judge';

const player = (id: string, nickname: string, isHost = false): PlayerSummary => ({
  id,
  nickname,
  score: 0,
  online: true,
  isHost,
  isJudge: false,
  inRound: false,
  hasSubmitted: false,
  hasVoted: false,
  swappedThisRound: false,
  handCount: 0,
});

const players = [player('h', 'Иван', true), player('m', 'Мария'), player('g', 'Георги')];

describe('first judge choice', () => {
  it('round-trips every choice through its select value', () => {
    const choices: FirstJudge[] = [
      { kind: 'host' },
      { kind: 'random' },
      { kind: 'player', playerId: 'm' },
    ];
    for (const choice of choices) expect(parseFirstJudge(firstJudgeValue(choice))).toEqual(choice);
  });

  it('offers the host, random, then every other player', () => {
    expect(firstJudgeOptions(players).map((option) => option.label)).toEqual([
      'Домакинът (Иван)',
      'Случаен играч',
      'Мария',
      'Георги',
    ]);
  });

  it('labels the current choice', () => {
    expect(firstJudgeLabel({ kind: 'player', playerId: 'g' }, players)).toBe('Георги');
    expect(firstJudgeLabel({ kind: 'random' }, players)).toBe('Случаен играч');
  });
});
