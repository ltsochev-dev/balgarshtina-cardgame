import {
  type CardRequestBody,
  type CreateRoomRequest,
  type CreateRoomResponse,
  cardRequestResponseSchema,
  createRoomResponseSchema,
  errorCodeSchema,
  httpErrorBodySchema,
  type JoinRoomResponse,
  joinRoomResponseSchema,
  type Locale,
  type PackSummary,
  packsResponseSchema,
  type RoomInfoResponse,
  roomInfoResponseSchema,
} from '@balgarshtina/protocol';
import type { z } from 'zod';
import type { ClientErrorCode } from './messages';

export class ApiError extends Error {
  constructor(readonly code: ClientErrorCode) {
    super(code);
    this.name = 'ApiError';
  }
}

export function errorCodeOf(error: unknown): ClientErrorCode {
  if (error instanceof ApiError) return error.code;
  return 'INTERNAL';
}

async function request<T>(path: string, schema: z.ZodType<T>, init?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(path, init);
  } catch {
    throw new ApiError('NETWORK');
  }
  const body: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const error = httpErrorBodySchema.safeParse(body);
    const code = error.success ? errorCodeSchema.parse(error.data.code) : 'INTERNAL';
    throw new ApiError(code);
  }
  const parsed = schema.safeParse(body);
  if (!parsed.success) throw new ApiError('INTERNAL');
  return parsed.data;
}

function postJson(body: unknown): RequestInit {
  return {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  };
}

export const api = {
  async packs(locale: Locale): Promise<PackSummary[]> {
    const result = await request(`/api/packs?locale=${locale}`, packsResponseSchema);
    return result.packs;
  },

  createRoom(body: CreateRoomRequest): Promise<CreateRoomResponse> {
    return request('/api/rooms', createRoomResponseSchema, postJson(body));
  },

  joinRoom(code: string, nickname: string): Promise<JoinRoomResponse> {
    return request(`/api/rooms/${code}/join`, joinRoomResponseSchema, postJson({ nickname }));
  },

  roomInfo(code: string): Promise<RoomInfoResponse> {
    return request(`/api/rooms/${code}`, roomInfoResponseSchema);
  },

  async suggestCard(body: CardRequestBody): Promise<void> {
    await request('/api/card-requests', cardRequestResponseSchema, postJson(body));
  },
};
