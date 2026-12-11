import type { FirstJudge, PlayerSummary } from '@balgarshtina/protocol';

export interface FirstJudgeOption {
  value: string;
  label: string;
}

export function firstJudgeValue(choice: FirstJudge): string {
  return choice.kind === 'player' ? `player:${choice.playerId}` : choice.kind;
}

export function parseFirstJudge(value: string): FirstJudge {
  if (value === 'random') return { kind: 'random' };
  if (value.startsWith('player:'))
    return { kind: 'player', playerId: value.slice('player:'.length) };
  return { kind: 'host' };
}

export function firstJudgeOptions(players: readonly PlayerSummary[]): FirstJudgeOption[] {
  const host = players.find((player) => player.isHost);
  return [
    { value: 'host', label: host ? `Домакинът (${host.nickname})` : 'Домакинът' },
    { value: 'random', label: 'Случаен играч' },
    ...players
      .filter((player) => !player.isHost)
      .map((player) => ({ value: `player:${player.id}`, label: player.nickname })),
  ];
}

export function firstJudgeLabel(choice: FirstJudge, players: readonly PlayerSummary[]): string {
  const value = firstJudgeValue(choice);
  return firstJudgeOptions(players).find((option) => option.value === value)?.label ?? 'Домакинът';
}
