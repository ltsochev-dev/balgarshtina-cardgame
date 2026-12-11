import type { PlayerSummary, PlayerView } from '@balgarshtina/protocol';
import { describe, expect, it } from 'vitest';
import { avatarColor, initialOf, MY_AVATAR_COLOR, playerStatus, waitingLabel } from './players';

const player = (
  id: string,
  nickname: string,
  extra: Partial<PlayerSummary> = {},
): PlayerSummary => ({
  id,
  nickname,
  score: 0,
  online: true,
  isHost: false,
  isJudge: false,
  inRound: true,
  hasSubmitted: false,
  swappedThisRound: false,
  handCount: 6,
  ...extra,
});

function submittingView(players: PlayerSummary[], playerId = 'me'): PlayerView {
  return {
    playerId,
    phase: 'submitting',
    settings: {
      locale: 'bg',
      packIds: [],
      nsfw: false,
      handSize: 6,
      scoreLimit: 7,
      maxPlayers: 10,
      pickTwoDrawsOne: true,
      firstJudge: { kind: 'host' },
    },
    players,
    hand: [],
    round: null,
    gameOver: null,
  };
}

describe('players', () => {
  it('lists who is still expected, leaving out the judge, submitters and late joiners', () => {
    const view = submittingView([
      player('j', 'Иван', { isJudge: true, inRound: false }),
      player('me', 'Мария'),
      player('a', 'Гошо', { hasSubmitted: true }),
      player('b', 'Петя', { online: false }),
      player('c', 'Деси', { inRound: false }),
    ]);
    expect(waitingLabel(view)).toBe('Чакаме: теб, Петя (офлайн)');
  });

  it('describes each player in the submitting phase', () => {
    const view = submittingView([]);
    expect(playerStatus(view, player('x', 'X', { isJudge: true })).tone).toBe('accent');
    expect(playerStatus(view, player('x', 'X', { hasSubmitted: true })).label).toBe('Изигра');
    expect(playerStatus(view, player('x', 'X', { online: false })).label).toBe('Офлайн');
    expect(playerStatus(view, player('x', 'X', { inRound: false })).label).toContain('следващия');
  });

  it('gives avatars a stable colour, yellow for you', () => {
    expect(avatarColor('p1', false)).toBe(avatarColor('p1', false));
    expect(avatarColor('p1', true)).toBe(MY_AVATAR_COLOR);
    expect(initialOf(' мария')).toBe('М');
  });
});
