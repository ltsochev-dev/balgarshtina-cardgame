import { describe, expect, it } from 'vitest';
import { buildApp } from './app.js';
import { loadEnv } from './env.js';

describe('app', () => {
  it('answers /healthz', async () => {
    const app = await buildApp(loadEnv({ LOG_LEVEL: 'silent' }));
    const res = await app.inject({ method: 'GET', url: '/healthz' });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ ok: true });
    await app.close();
  });
});
