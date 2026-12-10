import type { PlayerSummary } from '@balgarshtina/protocol';
import { avatarColor, initialOf } from '@/lib/players';
import { cn } from '@/lib/utils';

export function Avatar({
  player,
  isMe,
  className,
  ring,
}: {
  player: Pick<PlayerSummary, 'id' | 'nickname' | 'online'>;
  isMe: boolean;
  className?: string;
  ring?: boolean;
}) {
  return (
    <div
      aria-hidden="true"
      data-avatar={player.id}
      className={cn(
        'flex size-10 shrink-0 items-center justify-center rounded-full text-base font-extrabold text-background',
        !player.online && 'opacity-40',
        ring && 'ring-3 ring-accent ring-offset-2 ring-offset-background',
        className,
      )}
      style={{ background: avatarColor(player.id, isMe) }}
    >
      {initialOf(player.nickname)}
    </div>
  );
}
