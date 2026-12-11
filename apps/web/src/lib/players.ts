import type { PlayerId, PlayerSummary, PlayerView } from '@balgarshtina/protocol';

const AVATAR_COLORS = ['#FF8A65', '#7FB2FF', '#B892FF', '#5CD3C4', '#F28BB4'] as const;
export const MY_AVATAR_COLOR = '#FFD23F';

/** Stable per player, so colours don't shift when someone leaves. */
export function avatarColor(playerId: PlayerId, isMe: boolean): string {
  if (isMe) return MY_AVATAR_COLOR;
  let hash = 0;
  for (const char of playerId) hash = (hash * 31 + (char.codePointAt(0) ?? 0)) >>> 0;
  return AVATAR_COLORS[hash % AVATAR_COLORS.length] ?? AVATAR_COLORS[0];
}

export function initialOf(nickname: string): string {
  return (Array.from(nickname.trim())[0] ?? '?').toUpperCase();
}

export type StatusTone = 'default' | 'accent' | 'success' | 'muted';

export interface PlayerStatus {
  label: string;
  tone: StatusTone;
}

export function playerStatus(view: PlayerView, player: PlayerSummary): PlayerStatus {
  if (!player.online) return { label: 'Офлайн', tone: 'muted' };
  const isMe = player.id === view.playerId;
  const winnerIds = view.round?.winners.map((winner) => winner.playerId) ?? [];
  switch (view.phase) {
    case 'lobby':
      return { label: player.isHost ? 'Домакин' : 'Готов', tone: 'muted' };
    case 'submitting':
      if (player.isJudge) return { label: 'Съдия този рунд', tone: 'accent' };
      if (!player.inRound) return { label: 'Включва се следващия рунд', tone: 'muted' };
      if (player.hasSubmitted) return { label: 'Изигра', tone: 'success' };
      return isMe
        ? { label: 'Избираш карта', tone: 'default' }
        : { label: 'Мисли…', tone: 'muted' };
    case 'judging':
      if (player.isJudge) return { label: 'Избира победител', tone: 'accent' };
      return player.hasSubmitted
        ? { label: 'Изигра', tone: 'success' }
        : { label: 'Гледа', tone: 'muted' };
    case 'voting':
      if (!view.round?.voterIds.includes(player.id)) return { label: 'Гледа', tone: 'muted' };
      if (player.hasVoted) return { label: 'Гласува', tone: 'success' };
      return isMe
        ? { label: 'Избираш карта', tone: 'default' }
        : { label: 'Мисли…', tone: 'muted' };
    case 'roundResult':
      if (winnerIds.includes(player.id)) return { label: 'Печели рунда', tone: 'accent' };
      return { label: player.isJudge ? 'Съдия' : 'Гледа', tone: 'muted' };
    case 'gameOver':
      return view.gameOver?.winnerIds.includes(player.id)
        ? { label: 'Победител', tone: 'accent' }
        : { label: 'Край', tone: 'muted' };
  }
}

/** The players still expected to answer this round, or to vote in vote mode. */
export function waitingFor(view: PlayerView): PlayerSummary[] {
  if (view.phase === 'voting') {
    const voters = new Set(view.round?.voterIds);
    return view.players.filter((player) => voters.has(player.id) && !player.hasVoted);
  }
  if (view.phase !== 'submitting') return [];
  return view.players.filter((player) => player.inRound && !player.hasSubmitted);
}

/** The host can skip whoever the round is waiting for. */
export function canSkipPlayer(view: PlayerView, player: PlayerSummary): boolean {
  return waitingFor(view).some((waiting) => waiting.id === player.id);
}

/** The check mark on an avatar: played in most phases, voted while voting. */
export function isDoneThisPhase(view: PlayerView, player: PlayerSummary): boolean {
  return view.phase === 'voting' ? player.hasVoted : player.hasSubmitted;
}

export function waitingLabel(view: PlayerView): string {
  const names = waitingFor(view).map((player) => {
    const name = player.id === view.playerId ? 'теб' : player.nickname;
    return player.online ? name : `${name} (офлайн)`;
  });
  return names.length === 0 ? '' : `Чакаме: ${names.join(', ')}`;
}

export function findPlayer(view: PlayerView, playerId: PlayerId | null): PlayerSummary | undefined {
  return view.players.find((player) => player.id === playerId);
}

export function me(view: PlayerView): PlayerSummary | undefined {
  return findPlayer(view, view.playerId);
}

export function nicknameOf(view: PlayerView, playerId: PlayerId): string {
  return findPlayer(view, playerId)?.nickname ?? 'Някой';
}
