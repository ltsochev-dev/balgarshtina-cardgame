import {
  createRoomRequestSchema,
  createRoomResponseSchema,
  httpErrorBodySchema,
  joinRoomRequestSchema,
  joinRoomResponseSchema,
  roomInfoResponseSchema,
  roomParamsSchema,
} from '@balgarshtina/protocol';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import type { RoomManager } from '../rooms';
import { errorBody, httpStatusFor } from './errors';

export const CREATE_ROOM_RATE_LIMIT = { max: 10, timeWindow: '1 minute' };
export const JOIN_ROOM_RATE_LIMIT = { max: 30, timeWindow: '1 minute' };

const errorResponses = {
  400: httpErrorBodySchema,
  404: httpErrorBodySchema,
  409: httpErrorBodySchema,
  429: httpErrorBodySchema,
};

export const roomRoutes: FastifyPluginAsyncZod<{ manager: RoomManager }> = async (
  app,
  { manager },
) => {
  app.post(
    '/rooms',
    {
      config: { rateLimit: CREATE_ROOM_RATE_LIMIT },
      schema: {
        body: createRoomRequestSchema,
        response: { 201: createRoomResponseSchema, ...errorResponses },
      },
    },
    async (request, reply) => reply.code(201).send(manager.create(request.body)),
  );

  app.post(
    '/rooms/:code/join',
    {
      config: { rateLimit: JOIN_ROOM_RATE_LIMIT },
      schema: {
        params: roomParamsSchema,
        body: joinRoomRequestSchema,
        response: { 200: joinRoomResponseSchema, ...errorResponses },
      },
    },
    async (request, reply) => {
      const result = await manager.join(request.params.code, request.body.nickname);
      if (!result.ok) {
        return reply.code(httpStatusFor(result.error) as 404 | 409).send(errorBody(result.error));
      }
      return reply.code(200).send({ playerId: result.playerId, playerToken: result.playerToken });
    },
  );

  app.get(
    '/rooms/:code',
    {
      schema: {
        params: roomParamsSchema,
        response: { 200: roomInfoResponseSchema, 400: httpErrorBodySchema },
      },
    },
    async (request) => manager.info(request.params.code),
  );
};
