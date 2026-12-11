import { describe, expect, it, vi } from 'vitest';
import { requestCardReload, schemaUrlFrom } from './reload-client';

describe('requestCardReload', () => {
  it('posts with the bearer token and returns the room count', async () => {
    const fetchFn = vi.fn(async () => Response.json({ ok: true, rooms: 3 }));
    expect(await requestCardReload('https://x.test/api/cards/reload', 'secret', fetchFn)).toEqual({
      ok: true,
      rooms: 3,
    });
    expect(fetchFn).toHaveBeenCalledWith('https://x.test/api/cards/reload', {
      method: 'POST',
      headers: { authorization: 'Bearer secret' },
    });
  });

  it('reports a refused or failed request', async () => {
    const refused = vi.fn(async () => new Response(null, { status: 401 }));
    expect(await requestCardReload('https://x.test/r', 't', refused)).toEqual({
      ok: false,
      message: 'https://x.test/r answered 401',
    });
    const failed = vi.fn(async () => {
      throw new Error('ECONNREFUSED');
    });
    expect(await requestCardReload('https://x.test/r', 't', failed)).toEqual({
      ok: false,
      message: 'https://x.test/r: ECONNREFUSED',
    });
  });
});

describe('schemaUrlFrom', () => {
  it('puts pack.schema.json on the origin of the reload URL', () => {
    expect(schemaUrlFrom('https://x.test/api/cards/reload')).toBe(
      'https://x.test/pack.schema.json',
    );
    expect(schemaUrlFrom(undefined)).toBeUndefined();
    expect(schemaUrlFrom('not a url')).toBeUndefined();
  });
});
