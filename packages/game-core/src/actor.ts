import type { PlayerId } from '@balgarshtina/protocol';
import type { Actor } from './types';

export const byPlayer = (playerId: PlayerId): Actor => ({ kind: 'player', playerId });

export const byTimer: Actor = { kind: 'timer' };

export const byAdmin: Actor = { kind: 'admin' };
