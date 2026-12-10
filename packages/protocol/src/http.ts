import { z } from 'zod';
import { ERROR_MESSAGE_MAX_LENGTH, errorCodeSchema } from './errors';
import { localeSchema, phaseSchema, playerIdSchema } from './game';
import { nicknameSchema } from './nickname';
import { playerTokenSchema, roomCodeInputSchema, roomCodeSchema } from './room';

export const createRoomRequestSchema = z.strictObject({
  nickname: nicknameSchema,
  locale: localeSchema,
});
export type CreateRoomRequest = z.input<typeof createRoomRequestSchema>;

export const createRoomResponseSchema = z.object({
  code: roomCodeSchema,
  playerId: playerIdSchema,
  playerToken: playerTokenSchema,
});
export type CreateRoomResponse = z.infer<typeof createRoomResponseSchema>;

export const roomParamsSchema = z.object({ code: roomCodeInputSchema });
export type RoomParams = z.output<typeof roomParamsSchema>;

export const joinRoomRequestSchema = z.strictObject({
  nickname: nicknameSchema,
});
export type JoinRoomRequest = z.input<typeof joinRoomRequestSchema>;

export const joinRoomResponseSchema = z.object({
  playerId: playerIdSchema,
  playerToken: playerTokenSchema,
});
export type JoinRoomResponse = z.infer<typeof joinRoomResponseSchema>;

export const roomInfoResponseSchema = z.discriminatedUnion('exists', [
  z.object({ exists: z.literal(false) }),
  z.object({
    exists: z.literal(true),
    phase: phaseSchema,
    playerCount: z.number().int().min(0),
    maxPlayers: z.number().int().min(1),
    locale: localeSchema,
  }),
]);
export type RoomInfoResponse = z.infer<typeof roomInfoResponseSchema>;

export const packIdSchema = z.string().min(1);
export type PackId = z.infer<typeof packIdSchema>;

export const packsQuerySchema = z.object({
  locale: localeSchema.default('bg'),
});
export type PacksQuery = z.output<typeof packsQuerySchema>;

export const packSummarySchema = z.object({
  id: packIdSchema,
  slug: z.string().min(1),
  name: z.string().min(1),
  description: z.string().nullable(),
  nsfw: z.boolean(),
  promptCount: z.number().int().min(0),
  responseCount: z.number().int().min(0),
});
export type PackSummary = z.infer<typeof packSummarySchema>;

export const packsResponseSchema = z.object({
  packs: z.array(packSummarySchema),
});
export type PacksResponse = z.infer<typeof packsResponseSchema>;

export const httpErrorBodySchema = z.object({
  code: errorCodeSchema,
  message: z.string().max(ERROR_MESSAGE_MAX_LENGTH).optional(),
});
export type HttpErrorBody = z.infer<typeof httpErrorBodySchema>;
