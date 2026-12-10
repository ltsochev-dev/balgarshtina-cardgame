import type { Locale, PackSummary } from '@balgarshtina/protocol';
import Fastify from 'fastify';
import {
  serializerCompiler,
  validatorCompiler,
  type ZodTypeProvider,
} from 'fastify-type-provider-zod';
import { afterEach, describe, expect, it } from 'vitest';
import { registerErrorHandler } from './errors';
import { type PackSource, packRoutes } from './packs';

const basePack: PackSummary = {
  id: '1',
  slug: 'base',
  name: 'Основно тесте',
  description: null,
  nsfw: false,
  promptCount: 2,
  responseCount: 5,
};

class FakePacks implements PackSource {
  readonly requested: Locale[] = [];
  packsFor(locale: Locale): PackSummary[] {
    this.requested.push(locale);
    return [basePack];
  }
}

async function buildTestApp(packs: PackSource) {
  const app = Fastify({ logger: false }).withTypeProvider<ZodTypeProvider>();
  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);
  registerErrorHandler(app);
  await app.register(packRoutes, { prefix: '/api', packs });
  return app;
}

let app: Awaited<ReturnType<typeof buildTestApp>>;
afterEach(async () => {
  await app.close();
});

describe('GET /api/packs', () => {
  it('lists the packs of the requested locale', async () => {
    const packs = new FakePacks();
    app = await buildTestApp(packs);

    const res = await app.inject({ method: 'GET', url: '/api/packs?locale=en' });

    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ packs: [basePack] });
    expect(packs.requested).toEqual(['en']);
  });

  it('defaults to Bulgarian', async () => {
    const packs = new FakePacks();
    app = await buildTestApp(packs);

    await app.inject({ method: 'GET', url: '/api/packs' });

    expect(packs.requested).toEqual(['bg']);
  });

  it('rejects an unsupported locale with BAD_REQUEST', async () => {
    app = await buildTestApp(new FakePacks());

    const res = await app.inject({ method: 'GET', url: '/api/packs?locale=fr' });

    expect(res.statusCode).toBe(400);
    expect(res.json()).toMatchObject({ code: 'BAD_REQUEST' });
  });
});
