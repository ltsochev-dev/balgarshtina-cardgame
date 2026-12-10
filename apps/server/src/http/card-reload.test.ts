import Fastify from 'fastify';
import {
  serializerCompiler,
  validatorCompiler,
  type ZodTypeProvider,
} from 'fastify-type-provider-zod';
import { afterEach, describe, expect, it } from 'vitest';
import { cardReloadRoutes } from './card-reload';
import { registerErrorHandler } from './errors';

const TOKEN = 'a'.repeat(40);

async function buildTestApp() {
  const calls: number[] = [];
  const app = Fastify({ logger: false }).withTypeProvider<ZodTypeProvider>();
  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);
  registerErrorHandler(app);
  await app.register(cardReloadRoutes, {
    prefix: '/api',
    token: TOKEN,
    reload: async () => {
      calls.push(1);
      return { rooms: 2 };
    },
  });
  return { app, calls };
}

let app: Awaited<ReturnType<typeof buildTestApp>>['app'];
afterEach(async () => {
  await app.close();
});

describe('POST /api/cards/reload', () => {
  it('reloads with the right token and says how many games got the cards', async () => {
    const built = await buildTestApp();
    app = built.app;

    const res = await app.inject({
      method: 'POST',
      url: '/api/cards/reload',
      headers: { authorization: `Bearer ${TOKEN}` },
    });

    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ ok: true, rooms: 2 });
    expect(built.calls).toHaveLength(1);
  });

  it.each([
    ['no header', undefined],
    ['a wrong token', 'Bearer nope'],
    ['the token without Bearer', TOKEN],
  ])('refuses %s', async (_, authorization) => {
    const built = await buildTestApp();
    app = built.app;

    const res = await app.inject({
      method: 'POST',
      url: '/api/cards/reload',
      headers: authorization === undefined ? {} : { authorization },
    });

    expect(res.statusCode).toBe(401);
    expect(res.json()).toEqual({ code: 'UNAUTHORIZED' });
    expect(built.calls).toHaveLength(0);
  });
});
