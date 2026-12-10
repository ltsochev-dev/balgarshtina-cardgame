import { playerIdSchema, roomCodeSchema } from '@balgarshtina/protocol';
import { z } from 'zod';
import type { RoomManager, RoomSummary } from '../rooms';

const liveRoomCommandSchema = z.discriminatedUnion('command', [
  z.object({ command: z.literal('close'), code: roomCodeSchema }),
  z.object({ command: z.literal('kick'), code: roomCodeSchema, playerId: playerIdSchema }),
]);

export type LiveRoomCommand = z.infer<typeof liveRoomCommandSchema>;

export interface LiveRoomsResponse {
  rooms: RoomSummary[];
  notice?: { message: string; type: 'success' | 'error' };
}

export interface PageRequest {
  method?: string;
  payload?: unknown;
}

type LiveRooms = Pick<RoomManager, 'list' | 'closeRoom' | 'kick'>;

async function perform(manager: LiveRooms, command: LiveRoomCommand): Promise<string | null> {
  if (command.command === 'close') {
    return (await manager.closeRoom(command.code)) ? `Стая ${command.code} е затворена` : null;
  }
  return (await manager.kick(command.code, command.playerId))
    ? `Играчът е изгонен от стая ${command.code}`
    : null;
}

/** The handler of the "Игри на живо" page: GET lists the rooms, POST closes a room or kicks a player. */
export function liveRoomsHandler(manager: LiveRooms) {
  return async (request: PageRequest): Promise<LiveRoomsResponse> => {
    if (request.method !== 'post') return { rooms: manager.list() };
    const parsed = liveRoomCommandSchema.safeParse(request.payload);
    if (!parsed.success) {
      return { rooms: manager.list(), notice: { message: 'Невалидна заявка', type: 'error' } };
    }
    const done = await perform(manager, parsed.data);
    return {
      rooms: manager.list(),
      notice: done
        ? { message: done, type: 'success' }
        : { message: 'Стаята или играчът вече ги няма', type: 'error' },
    };
  };
}
