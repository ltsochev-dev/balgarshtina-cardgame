import { PACK_SCHEMA_PATH, packFileJsonSchema } from '@balgarshtina/protocol';
import type { FastifyInstance } from 'fastify';

/** Serves the pack file's JSON Schema, so an editor checks and completes a file that sets `$schema`. */
export function registerPackSchema(app: FastifyInstance): void {
  const body = JSON.stringify(packFileJsonSchema());
  app.get(PACK_SCHEMA_PATH, async (_request, reply) =>
    reply
      .type('application/schema+json; charset=utf-8')
      .header('cache-control', 'public, max-age=3600')
      .send(body),
  );
}
