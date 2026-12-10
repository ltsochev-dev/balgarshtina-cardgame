import {
  CARD_REQUEST_BODY_LIMIT_BYTES,
  cardRequestBodySchema,
  cardRequestResponseSchema,
  httpErrorBodySchema,
} from '@balgarshtina/protocol';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import type { CardRequestSink } from '../cards/card-requests';
import { errorBody } from './errors';

export const CARD_REQUEST_RATE_LIMIT = { max: 10, timeWindow: '10 minutes' };

export const cardRequestRoutes: FastifyPluginAsyncZod<{ requests: CardRequestSink }> = async (
  app,
  { requests },
) => {
  app.post(
    '/card-requests',
    {
      bodyLimit: CARD_REQUEST_BODY_LIMIT_BYTES,
      config: { rateLimit: CARD_REQUEST_RATE_LIMIT },
      schema: {
        body: cardRequestBodySchema,
        response: {
          201: cardRequestResponseSchema,
          400: httpErrorBodySchema,
          409: httpErrorBodySchema,
          413: httpErrorBodySchema,
          429: httpErrorBodySchema,
        },
      },
    },
    async (request, reply) => {
      const { website, ...card } = request.body;
      // A bot that filled the honeypot gets the same answer as a person, so it learns nothing.
      if (website) {
        request.log.info('dropped a card request that filled the honeypot');
        return reply.code(201).send({ ok: true });
      }
      const result = await requests.submit(card);
      if (!result.ok) return reply.code(409).send(errorBody(result.error));
      return reply.code(201).send({ ok: true });
    },
  );
};
