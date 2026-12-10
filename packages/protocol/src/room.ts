import { z } from 'zod';

export const roomCodeSchema = z.string().regex(/^[A-Z]{4}$/);
export type RoomCode = z.infer<typeof roomCodeSchema>;

export const roomCodeInputSchema = z.string().trim().toUpperCase().pipe(roomCodeSchema);

export const PLAYER_TOKEN_MAX_LENGTH = 128;
export const playerTokenSchema = z.string().min(1).max(PLAYER_TOKEN_MAX_LENGTH);
export type PlayerToken = z.infer<typeof playerTokenSchema>;
