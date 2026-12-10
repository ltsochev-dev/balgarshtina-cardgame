import { describe, expect, it } from 'vitest';
import { buildApp, redactPlayerToken } from './app';
import { loadEnv } from './env';

describe('app', () => {
  it('answers /healthz', async () => {
    const app = await buildApp(
      loadEnv({
        LOG_LEVEL: 'silent',
        DATABASE_URL: 'postgres://balgarshtina:balgarshtina@localhost:5432/balgarshtina',
      }),
    );
    const res = await app.inject({ method: 'GET', url: '/healthz' });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ ok: true });
    await app.close();
  });
});

describe('redactPlayerToken', () => {
  it('hides the token in a /ws URL', () => {
    expect(redactPlayerToken('/ws?room=KQZP&token=secret&x=1')).toBe(
      '/ws?room=KQZP&token=[redacted]&x=1',
    );
    expect(redactPlayerToken('/ws?token=secret')).toBe('/ws?token=[redacted]');
  });
});
