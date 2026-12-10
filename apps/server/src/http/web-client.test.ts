import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import Fastify, { type FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { hasWebClient, registerWebClient } from './web-client';

let root: string;
let app: FastifyInstance;

beforeAll(async () => {
  root = mkdtempSync(join(tmpdir(), 'web-client-'));
  mkdirSync(join(root, 'assets'));
  writeFileSync(join(root, 'index.html'), '<!doctype html><title>app</title>');
  writeFileSync(join(root, 'assets', 'app-1234.js'), 'console.log(1)');
  writeFileSync(join(root, 'favicon.svg'), '<svg></svg>');

  app = Fastify({ logger: false });
  app.get('/api/packs', async () => ({ packs: [] }));
  await registerWebClient(app, root);
});

afterAll(async () => {
  await app.close();
  rmSync(root, { recursive: true, force: true });
});

describe('registerWebClient', () => {
  it('detects a build by its index.html', () => {
    expect(hasWebClient(root)).toBe(true);
    expect(hasWebClient(join(root, 'assets'))).toBe(false);
  });

  it.each(['/', '/new', '/KQZP', '/KQZP?x=1'])(
    'answers %s with index.html, revalidated',
    async (url) => {
      const res = await app.inject({ method: 'GET', url });
      expect(res.statusCode).toBe(200);
      expect(res.body).toContain('<title>app</title>');
      expect(res.headers['cache-control']).toBe('no-cache');
    },
  );

  it('serves hashed assets with a long cache and other files revalidated', async () => {
    const asset = await app.inject({ method: 'GET', url: '/assets/app-1234.js' });
    expect(asset.statusCode).toBe(200);
    expect(asset.headers['cache-control']).toContain('immutable');

    const icon = await app.inject({ method: 'GET', url: '/favicon.svg' });
    expect(icon.statusCode).toBe(200);
    expect(icon.headers['cache-control']).toBe('no-cache');
  });

  it('keeps API routes and answers unknown server paths and missing files with a 404', async () => {
    expect((await app.inject({ method: 'GET', url: '/api/packs' })).json()).toEqual({ packs: [] });
    for (const url of ['/api/nope', '/assets/missing-9999.js', '/admin/x']) {
      const res = await app.inject({ method: 'GET', url });
      expect(res.statusCode).toBe(404);
      expect(res.json()).toMatchObject({ code: 'BAD_REQUEST' });
    }
    expect((await app.inject({ method: 'POST', url: '/KQZP' })).statusCode).toBe(404);
  });
});
