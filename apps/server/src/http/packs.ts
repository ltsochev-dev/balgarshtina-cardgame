import type { Locale, PackSummary } from '@balgarshtina/protocol';
import { httpErrorBodySchema, packsQuerySchema, packsResponseSchema } from '@balgarshtina/protocol';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';

export interface PackSource {
  packsFor(locale: Locale): PackSummary[];
}

export const packRoutes: FastifyPluginAsyncZod<{ packs: PackSource }> = async (app, { packs }) => {
  app.get(
    '/packs',
    {
      schema: {
        querystring: packsQuerySchema,
        response: { 200: packsResponseSchema, 400: httpErrorBodySchema },
      },
    },
    async (request) => ({ packs: packs.packsFor(request.query.locale) }),
  );
};
