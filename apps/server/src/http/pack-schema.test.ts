import { PACK_FORMAT } from '@balgarshtina/protocol';
import Fastify from 'fastify';
import { describe, expect, it } from 'vitest';
import { registerPackSchema } from './pack-schema';

describe('GET /pack.schema.json', () => {
  it('serves the pack file JSON Schema', async () => {
    const app = Fastify({ logger: false });
    registerPackSchema(app);
    const response = await app.inject({ method: 'GET', url: '/pack.schema.json' });
    await app.close();

    expect(response.statusCode).toBe(200);
    expect(response.headers['content-type']).toBe('application/schema+json; charset=utf-8');
    const schema = response.json();
    expect(schema.$schema).toBe('https://json-schema.org/draft/2020-12/schema');
    expect(schema.properties.format.const).toBe(PACK_FORMAT);
  });
});
