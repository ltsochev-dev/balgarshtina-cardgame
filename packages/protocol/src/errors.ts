import { z } from 'zod';
import { gameErrorCodeSchema } from './game';

export const transportErrorCodeSchema = z.enum([
  'BAD_REQUEST',
  'UNAUTHORIZED',
  'ROOM_NOT_FOUND',
  'RATE_LIMITED',
  'CARD_EXISTS',
  'INTERNAL',
]);
export type TransportErrorCode = z.infer<typeof transportErrorCodeSchema>;

export const errorCodeSchema = z.enum([
  ...gameErrorCodeSchema.options,
  ...transportErrorCodeSchema.options,
]);
export type ErrorCode = z.infer<typeof errorCodeSchema>;

export const ERROR_MESSAGE_MAX_LENGTH = 500;
