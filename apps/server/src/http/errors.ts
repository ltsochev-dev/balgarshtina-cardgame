import {
  ERROR_MESSAGE_MAX_LENGTH,
  type ErrorCode,
  type HttpErrorBody,
  type TransportErrorCode,
  transportErrorCodeSchema,
} from '@balgarshtina/protocol';
import type { FastifyError, FastifyInstance } from 'fastify';
import { hasZodFastifySchemaValidationErrors } from 'fastify-type-provider-zod';

const TRANSPORT_STATUS: Record<TransportErrorCode, number> = {
  BAD_REQUEST: 400,
  UNAUTHORIZED: 401,
  ROOM_NOT_FOUND: 404,
  RATE_LIMITED: 429,
  CARD_EXISTS: 409,
  INTERNAL: 500,
};

export function httpStatusFor(code: ErrorCode): number {
  const transport = transportErrorCodeSchema.safeParse(code);
  return transport.success ? TRANSPORT_STATUS[transport.data] : 409;
}

export function errorBody(code: ErrorCode, message?: string): HttpErrorBody {
  return message === undefined
    ? { code }
    : { code, message: message.slice(0, ERROR_MESSAGE_MAX_LENGTH) };
}

/** Every error leaves the server as `{ code, message? }`, never as Fastify's default body. */
export function registerErrorHandler(app: FastifyInstance): void {
  app.setErrorHandler((err: FastifyError, request, reply) => {
    if (hasZodFastifySchemaValidationErrors(err)) {
      return reply.code(400).send(errorBody('BAD_REQUEST', err.message));
    }
    const status = err.statusCode ?? 500;
    if (status === 429) {
      return reply.code(429).send(errorBody('RATE_LIMITED', err.message));
    }
    if (status >= 400 && status < 500) {
      return reply.code(status).send(errorBody('BAD_REQUEST', err.message));
    }
    request.log.error({ err }, 'Request failed');
    return reply.code(500).send(errorBody('INTERNAL'));
  });
}
