import { healthResponseSchema } from '@balgarshtina/protocol';
import websocket from '@fastify/websocket';
import Fastify from 'fastify';
import {
  serializerCompiler,
  validatorCompiler,
  type ZodTypeProvider,
} from 'fastify-type-provider-zod';
import type { Env } from './env.js';

export async function buildApp(env: Env) {
  const app = Fastify({ logger: { level: env.LOG_LEVEL } }).withTypeProvider<ZodTypeProvider>();
  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);

  await app.register(websocket);

  app.get('/healthz', { schema: { response: { 200: healthResponseSchema } } }, async () => ({
    ok: true as const,
  }));

  return app;
}
