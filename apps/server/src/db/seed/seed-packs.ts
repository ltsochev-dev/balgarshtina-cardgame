import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parsePackFileText } from '@balgarshtina/protocol';
import { importPack } from '../../cards/pack-import';
import type { Database } from '../client';

export const SEED_PACKS_DIR = new URL('./packs/', import.meta.url);
const PACK_FILE_SUFFIX = '.pack.json';

export interface SeedPackFile {
  name: string;
  text: string;
}

export type SeedPackResult =
  | { name: string; slug: string; status: 'created'; cardCount: number }
  | { name: string; slug: string; status: 'exists' };

export async function readSeedPackFiles(
  dir: URL | string = SEED_PACKS_DIR,
): Promise<SeedPackFile[]> {
  const path = typeof dir === 'string' ? dir : fileURLToPath(dir);
  const names = (await readdir(path)).filter((name) => name.endsWith(PACK_FILE_SUFFIX)).sort();
  return Promise.all(
    names.map(async (name) => ({ name, text: await readFile(join(path, name), 'utf8') })),
  );
}

/**
 * Creates each pack whose slug the database does not have yet; an existing pack is never updated,
 * so admin edits survive a rerun. A file with errors stops the seeder before anything is written.
 */
export async function seedPacks(db: Database, files: SeedPackFile[]): Promise<SeedPackResult[]> {
  const parsed = files.map((file) => {
    const result = parsePackFileText(file.text);
    if (!result.ok) throw new Error(`${file.name}:\n${result.errors.join('\n')}`);
    return { name: file.name, file: result.file };
  });
  const results: SeedPackResult[] = [];
  for (const { name, file } of parsed) {
    const result = await importPack(db, file, { update: false, dryRun: false });
    const slug = file.pack.slug;
    if (result.status === 'exists') {
      results.push({ name, slug, status: 'exists' });
    } else if (result.status === 'imported') {
      results.push({ name, slug, status: 'created', cardCount: result.plan.added.length });
    } else {
      throw new Error(`${name}:\n${result.plan.errors.join('\n')}`);
    }
  }
  return results;
}
