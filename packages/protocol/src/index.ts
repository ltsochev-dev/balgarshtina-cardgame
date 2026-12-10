// zod schemas shared by server and client. See docs/protocol.md.
import { z } from 'zod';

export * from './game';

export const roomCodeSchema = z.string().regex(/^[A-Z]{4}$/);
export type RoomCode = z.infer<typeof roomCodeSchema>;

export const healthResponseSchema = z.object({ ok: z.literal(true) });
export type HealthResponse = z.infer<typeof healthResponseSchema>;
