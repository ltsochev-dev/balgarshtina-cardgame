import rateLimit from '@fastify/rate-limit';
import Fastify from 'fastify';
import {
  serializerCompiler,
  validatorCompiler,
  type ZodTypeProvider,
} from 'fastify-type-provider-zod';
import { afterEach, describe, expect, it } from 'vitest';
import type { CardRequestResult, CardRequestSink, SuggestedCard } from '../cards/card-requests';
import { CARD_REQUEST_RATE_LIMIT, cardRequestRoutes } from './card-requests';
import { registerErrorHandler } from './errors';

class FakeRequests implements CardRequestSink {
  readonly submitted: SuggestedCard[] = [];
  constructor(private readonly result: CardRequestResult = { ok: true }) {}
  async submit(card: SuggestedCard): Promise<CardRequestResult> {
    this.submitted.push(card);
    return this.result;
  }
}

async function buildTestApp(requests: CardRequestSink) {
  const app = Fastify({ logger: false }).withTypeProvider<ZodTypeProvider>();
  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);
  registerErrorHandler(app);
  await app.register(rateLimit, { global: false });
  await app.register(cardRequestRoutes, { prefix: '/api', requests });
  return app;
}

const post = (body: unknown) =>
  app.inject({ method: 'POST', url: '/api/card-requests', payload: body as object });

let app: Awaited<ReturnType<typeof buildTestApp>>;
afterEach(async () => {
  await app.close();
});

describe('POST /api/card-requests', () => {
  it('passes the normalized card on and answers 201', async () => {
    const requests = new FakeRequests();
    app = await buildTestApp(requests);

    const res = await post({ type: 'prompt', text: ' Какво крие _____? ', authorName: 'Мария' });

    expect(res.statusCode).toBe(201);
    expect(res.json()).toEqual({ ok: true });
    expect(requests.submitted).toEqual([
      { type: 'prompt', text: 'Какво крие ___?', nsfw: false, authorName: 'Мария' },
    ]);
  });

  it('answers CARD_EXISTS with 409', async () => {
    app = await buildTestApp(new FakeRequests({ ok: false, error: 'CARD_EXISTS' }));

    const res = await post({ type: 'response', text: 'Баба ми на дискотека' });

    expect(res.statusCode).toBe(409);
    expect(res.json()).toEqual({ code: 'CARD_EXISTS' });
  });

  it('rejects a prompt without a blank with BAD_REQUEST', async () => {
    const requests = new FakeRequests();
    app = await buildTestApp(requests);

    const res = await post({ type: 'prompt', text: 'Няма празно място' });

    expect(res.statusCode).toBe(400);
    expect(res.json()).toMatchObject({ code: 'BAD_REQUEST' });
    expect(requests.submitted).toEqual([]);
  });

  it('answers a filled honeypot like a success but saves nothing', async () => {
    const requests = new FakeRequests();
    app = await buildTestApp(requests);

    const res = await post({ type: 'response', text: 'Спам', website: 'http://spam.example' });

    expect(res.statusCode).toBe(201);
    expect(requests.submitted).toEqual([]);
  });

  it('refuses a body over the size limit', async () => {
    app = await buildTestApp(new FakeRequests());

    const res = await post({ type: 'response', text: 'я'.repeat(5000) });

    expect(res.statusCode).toBe(413);
  });

  it(`allows ${CARD_REQUEST_RATE_LIMIT.max} suggestions per window, then answers RATE_LIMITED`, async () => {
    app = await buildTestApp(new FakeRequests());
    for (let i = 0; i < CARD_REQUEST_RATE_LIMIT.max; i++) {
      expect((await post({ type: 'response', text: `Карта ${i}` })).statusCode).toBe(201);
    }

    const res = await post({ type: 'response', text: 'Още една' });

    expect(res.statusCode).toBe(429);
    expect(res.json()).toMatchObject({ code: 'RATE_LIMITED' });
  });
});
