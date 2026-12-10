import { createHash, timingSafeEqual } from 'node:crypto';
import { httpErrorBodySchema } from '@balgarshtina/protocol';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { errorBody } from './errors';

export const CARD_RELOAD_RATE_LIMIT = { max: 10, timeWindow: '1 minute' };

const cardReloadResponseSchema = z.object({ ok: z.literal(true), rooms: z.number().int() });

export interface CardReloadResult {
  rooms: number;
}

export interface CardReloadOptions {
  token: string;
  reload: () => Promise<CardReloadResult>;
}

const digest = (value: string) => createHash('sha256').update(value).digest();

function bearerMatches(header: string | undefined, token: string): boolean {
  const presented = header?.match(/^Bearer (.+)$/)?.[1];
  return presented !== undefined && timingSafeEqual(digest(presented), digest(token));
}

/** Reloads the card catalog from the database and hands the new cards to every running game. */
export const cardReloadRoutes: FastifyPluginAsyncZod<CardReloadOptions> = async (
  app,
  { token, reload },
) => {
  app.post(
    '/cards/reload',
    {
      config: { rateLimit: CARD_RELOAD_RATE_LIMIT },
      schema: {
        response: {
          200: cardReloadResponseSchema,
          401: httpErrorBodySchema,
          429: httpErrorBodySchema,
        },
      },
    },
    async (request, reply) => {
      if (!bearerMatches(request.headers.authorization, token)) {
        return reply.code(401).send(errorBody('UNAUTHORIZED'));
      }
      const { rooms } = await reload();
      return { ok: true as const, rooms };
    },
  );
};
