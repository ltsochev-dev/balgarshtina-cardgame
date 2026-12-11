import { PACK_FORMAT, type PackFile } from '@balgarshtina/protocol';
import { describe, expect, it, vi } from 'vitest';
import type { PackImportOptions, PackImportResult } from '../cards/pack-import';
import { type PackPlan, planPackImport } from '../cards/pack-plan';
import { packImportHandler } from './pack-import-page';

const text = JSON.stringify({
  format: PACK_FORMAT,
  version: 1,
  pack: { slug: 'office', name: { bg: 'Офисът' } },
  responses: ['Кафе'],
});

function setup(status: 'planned' | 'imported' | 'exists' = 'planned') {
  const calls: PackImportOptions[] = [];
  const importPack = vi.fn(
    async (file: PackFile, options: PackImportOptions): Promise<PackImportResult> => {
      calls.push(options);
      if (status === 'exists') return { status, slug: file.pack.slug };
      const plan: PackPlan = planPackImport(file, null, []);
      return { status, plan };
    },
  );
  const reloadCatalog = vi.fn(async () => {});
  const handler = packImportHandler({ importPack, reloadCatalog }, { error: () => {} });
  return { handler, calls, reloadCatalog, importPack };
}

describe('packImportHandler', () => {
  it('shows an empty form on GET and for an empty text', async () => {
    const { handler, importPack } = setup();
    expect(await handler({ method: 'get' })).toEqual({ status: 'empty' });
    expect(await handler({ method: 'post', payload: { text: '  ' } })).toEqual({
      status: 'empty',
    });
    expect(importPack).not.toHaveBeenCalled();
  });

  it('lists the file errors without importing', async () => {
    const { handler, importPack } = setup();
    expect(await handler({ method: 'post', payload: { text: '{"format": "other"}' } })).toEqual({
      status: 'invalid',
      errors: ['not a pack file: "format" must be "balgarshtina.pack"'],
    });
    expect(importPack).not.toHaveBeenCalled();
  });

  it('runs a dry run until confirmed, then imports and reloads the catalog', async () => {
    const dry = setup('planned');
    const response = await dry.handler({ method: 'post', payload: { text, update: 'true' } });
    expect(dry.calls).toEqual([{ update: true, dryRun: true }]);
    expect(response).toMatchObject({
      status: 'planned',
      plan: {
        slug: 'office',
        mode: 'create',
        summary: { added: 1, changed: 0, retired: 0, errors: 0 },
        added: [{ source: 'responses[0]', importId: 'r1', type: 'response', text: 'Кафе' }],
      },
    });
    expect(dry.reloadCatalog).not.toHaveBeenCalled();

    const real = setup('imported');
    await real.handler({ method: 'post', payload: { text, confirm: true } });
    expect(real.calls).toEqual([{ update: false, dryRun: false }]);
    expect(real.reloadCatalog).toHaveBeenCalledOnce();
  });

  it('passes on an existing slug', async () => {
    const { handler } = setup('exists');
    expect(await handler({ method: 'post', payload: { text } })).toEqual({
      status: 'exists',
      slug: 'office',
    });
  });
});
