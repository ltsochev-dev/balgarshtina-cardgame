import { existsSync } from 'node:fs';
import { join, resolve, sep } from 'node:path';
import fastifyStatic from '@fastify/static';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { errorBody } from './errors';

/** Resolves to apps/web/dist both from src/ (tsx) and from the dist/ bundle. */
export const DEFAULT_WEB_DIST_DIR = resolve(import.meta.dirname, '../../web/dist');

const SERVER_PREFIXES = ['/api', '/ws', '/admin', '/healthz'];

function pathOf(url: string): string {
  return url.split('?')[0] ?? url;
}

function isServerPath(path: string): boolean {
  return SERVER_PREFIXES.some((prefix) => path === prefix || path.startsWith(`${prefix}/`));
}

/** A missing /assets/app-1234.js must stay a 404: answering it with index.html breaks the page. */
function looksLikeFile(path: string): boolean {
  return (path.split('/').pop() ?? '').includes('.');
}

function wantsAppPage(request: FastifyRequest): boolean {
  const path = pathOf(request.url);
  return (
    (request.method === 'GET' || request.method === 'HEAD') &&
    !isServerPath(path) &&
    !looksLikeFile(path)
  );
}

export function hasWebClient(root: string): boolean {
  return existsSync(join(root, 'index.html'));
}

/**
 * Serves the Vite build from `root`. Paths that are not files and not the server's own
 * (`/`, `/new`, a room link like `/KQZP`) get index.html. Hashed files in /assets are
 * cached for a year; everything else is revalidated so a deploy is picked up at once.
 */
export async function registerWebClient(app: FastifyInstance, root: string): Promise<void> {
  const assetsDir = join(root, 'assets') + sep;
  await app.register(fastifyStatic, {
    root,
    index: false,
    setHeaders(reply, filePath) {
      reply.header(
        'cache-control',
        filePath.startsWith(assetsDir) ? 'public, max-age=31536000, immutable' : 'no-cache',
      );
    },
  });

  app.get('/', (_request, reply) => reply.sendFile('index.html'));
  app.setNotFoundHandler((request, reply) => {
    if (wantsAppPage(request)) return reply.sendFile('index.html');
    return reply
      .code(404)
      .send(errorBody('BAD_REQUEST', `Route ${request.method} ${pathOf(request.url)} not found`));
  });
}
