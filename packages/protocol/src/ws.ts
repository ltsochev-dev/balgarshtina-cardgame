import { z } from 'zod';
import { ERROR_MESSAGE_MAX_LENGTH, errorCodeSchema } from './errors';
import {
  clientActionSchema,
  gameEventSchema,
  playerIdSchema,
  playerViewSchema,
  publicViewSchema,
} from './game';
import { quickPhraseSchema } from './phrases';
import { playerTokenSchema, roomCodeInputSchema } from './room';

export const WS_PATH = '/ws';

export const wsQuerySchema = z.object({
  room: roomCodeInputSchema,
  token: playerTokenSchema,
});
export type WsQuery = z.output<typeof wsQuerySchema>;

/** A watcher (the TV view) needs no token: it sees only what every player sees, and the room code already lets anyone in. */
export const wsWatchQuerySchema = z.object({
  room: roomCodeInputSchema,
  watch: z.literal('1'),
});
export type WsWatchQuery = z.output<typeof wsWatchQuerySchema>;

export const WS_CLOSE = {
  REPLACED: 4000,
  UNAUTHORIZED: 4001,
  ROOM_NOT_FOUND: 4002,
  KICKED: 4003,
  LEFT: 4004,
  ROOM_CLOSED: 4005,
  TOO_MANY_WATCHERS: 4006,
} as const;
export type WsCloseCode = (typeof WS_CLOSE)[keyof typeof WS_CLOSE];

const appCloseCodes: ReadonlySet<number> = new Set(Object.values(WS_CLOSE));

export function shouldReconnect(closeCode: number): boolean {
  return !appCloseCodes.has(closeCode);
}

export const REQUEST_ID_MAX_LENGTH = 64;
export const requestIdSchema = z.string().min(1).max(REQUEST_ID_MAX_LENGTH);
export type RequestId = z.infer<typeof requestIdSchema>;

export const MAX_CLIENT_MESSAGE_LENGTH = 4096;

export const actionMessageSchema = z.strictObject({
  t: z.literal('action'),
  id: requestIdSchema,
  action: clientActionSchema,
});

export const phraseMessageSchema = z.strictObject({
  t: z.literal('phrase'),
  id: requestIdSchema,
  phraseId: quickPhraseSchema,
});

export const clientMessageSchema = z.discriminatedUnion('t', [
  actionMessageSchema,
  phraseMessageSchema,
]);
export type ClientMessage = z.infer<typeof clientMessageSchema>;

export const stateMessageSchema = z.object({
  t: z.literal('state'),
  version: z.number().int().min(0),
  view: playerViewSchema,
});

export const publicStateMessageSchema = z.object({
  t: z.literal('publicState'),
  version: z.number().int().min(0),
  view: publicViewSchema,
});

export const watchersMessageSchema = z.object({
  t: z.literal('watchers'),
  count: z.number().int().min(0),
});

export const ackMessageSchema = z.object({
  t: z.literal('ack'),
  id: requestIdSchema,
});

export const errorMessageSchema = z.object({
  t: z.literal('error'),
  id: requestIdSchema.optional(),
  code: errorCodeSchema,
  message: z.string().max(ERROR_MESSAGE_MAX_LENGTH).optional(),
});

/** A phrase is not a game event: it never goes through game-core, so it is added here. */
export const phraseEventSchema = z.object({
  type: z.literal('phrase'),
  playerId: playerIdSchema,
  phraseId: quickPhraseSchema,
});

export const roomEventSchema = z.discriminatedUnion('type', [
  ...gameEventSchema.options,
  phraseEventSchema,
]);
export type RoomEvent = z.infer<typeof roomEventSchema>;

export const eventMessageSchema = z.object({
  t: z.literal('event'),
  event: roomEventSchema,
});

export const serverMessageSchema = z.discriminatedUnion('t', [
  stateMessageSchema,
  publicStateMessageSchema,
  watchersMessageSchema,
  ackMessageSchema,
  errorMessageSchema,
  eventMessageSchema,
]);
export type ServerMessage = z.infer<typeof serverMessageSchema>;
export type StateMessage = z.infer<typeof stateMessageSchema>;
export type PublicStateMessage = z.infer<typeof publicStateMessageSchema>;
export type PhraseMessage = z.infer<typeof phraseMessageSchema>;
export type AckMessage = z.infer<typeof ackMessageSchema>;
export type ErrorMessage = z.infer<typeof errorMessageSchema>;
export type EventMessage = z.infer<typeof eventMessageSchema>;

export type ParseFailureReason = 'TOO_LARGE' | 'INVALID_JSON' | 'INVALID_SHAPE';

export type ParseResult<T> =
  | { ok: true; message: T }
  | { ok: false; reason: ParseFailureReason; requestId?: RequestId; detail: string };

function parseMessage<T>(raw: string, schema: z.ZodType<T>, maxLength: number): ParseResult<T> {
  if (raw.length > maxLength) {
    return { ok: false, reason: 'TOO_LARGE', detail: `Message longer than ${maxLength}` };
  }
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    return { ok: false, reason: 'INVALID_JSON', detail: 'Message is not valid JSON' };
  }
  const result = schema.safeParse(json);
  if (result.success) {
    return { ok: true, message: result.data };
  }
  const failure: ParseResult<T> = {
    ok: false,
    reason: 'INVALID_SHAPE',
    detail: z.prettifyError(result.error),
  };
  const requestId = extractRequestId(json);
  return requestId === undefined ? failure : { ...failure, requestId };
}

function extractRequestId(json: unknown): RequestId | undefined {
  if (typeof json !== 'object' || json === null || !('id' in json)) {
    return undefined;
  }
  const id = requestIdSchema.safeParse(json.id);
  return id.success ? id.data : undefined;
}

export function parseClientMessage(raw: string): ParseResult<ClientMessage> {
  return parseMessage(raw, clientMessageSchema, MAX_CLIENT_MESSAGE_LENGTH);
}

export function parseServerMessage(raw: string): ParseResult<ServerMessage> {
  return parseMessage(raw, serverMessageSchema, Number.POSITIVE_INFINITY);
}

export function encodeClientMessage(message: ClientMessage): string {
  return JSON.stringify(message);
}

export function encodeServerMessage(message: ServerMessage): string {
  return JSON.stringify(message);
}
