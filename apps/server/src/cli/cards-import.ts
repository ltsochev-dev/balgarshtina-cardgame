import { readFile, stat } from 'node:fs/promises';
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { PACK_FILE_MAX_BYTES, parsePackFileText } from '@balgarshtina/protocol';
import { importPack } from '../cards/pack-import';
import { hasChanges } from '../cards/pack-plan';
import { planReport } from '../cards/pack-report';
import { requestCardReload } from '../cards/reload-client';
import { createDatabase } from '../db/client';
import { runMigrations } from '../db/migrate';
import { loadEnv } from '../env';

/** pnpm runs package scripts in apps/server; paths are meant relative to where the command was typed. */
const fromCaller = (path: string) => resolve(process.env.INIT_CWD ?? process.cwd(), path);

const USAGE =
  'usage: pnpm --filter @balgarshtina/server cards:import <file> [--update] [--dry-run]';

async function readPackFile(path: string): Promise<string> {
  const { size } = await stat(path);
  if (size > PACK_FILE_MAX_BYTES) {
    throw new Error(
      `${path} is ${size} bytes; a pack file is at most ${PACK_FILE_MAX_BYTES} bytes`,
    );
  }
  return readFile(path, 'utf8');
}

async function reloadServer(): Promise<void> {
  const url = process.env.CARD_RELOAD_URL;
  const token = process.env.CARD_RELOAD_TOKEN;
  if (!url || !token) {
    console.log(
      'Running servers still have the old cards: call POST /api/cards/reload (or set CARD_RELOAD_URL and CARD_RELOAD_TOKEN to have this command call it).',
    );
    return;
  }
  const reload = await requestCardReload(url, token);
  console.log(
    reload.ok
      ? `Card catalog reloaded; ${reload.rooms} running games got the new cards.`
      : `Reloading the card catalog failed (${reload.message}); call POST /api/cards/reload by hand.`,
  );
}

async function main(): Promise<number> {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      update: { type: 'boolean', default: false },
      'dry-run': { type: 'boolean', default: false },
    },
  });
  const [path] = positionals;
  if (!path || positionals.length > 1) {
    console.error(USAGE);
    return 2;
  }
  const parsed = parsePackFileText(await readPackFile(fromCaller(path)));
  if (!parsed.ok) {
    for (const error of parsed.errors) console.error(`error: ${error}`);
    console.error(`${path}: nothing imported`);
    return 1;
  }

  const env = loadEnv();
  const database = createDatabase(env.DATABASE_URL, (err) => console.error(err));
  try {
    await runMigrations(database.db);
    const dryRun = values['dry-run'];
    const result = await importPack(database.db, parsed.file, { update: values.update, dryRun });
    if (result.status === 'exists') {
      console.error(`Pack "${result.slug}" already exists; run with --update to update it.`);
      return 1;
    }
    for (const line of planReport(result.plan)) console.log(line);
    if (result.status === 'refused') {
      console.error('The file has errors: nothing imported.');
      return 1;
    }
    if (result.status === 'planned') {
      console.log('Dry run: nothing written.');
      return 0;
    }
    if (hasChanges(result.plan)) await reloadServer();
    else console.log('Nothing changed.');
    return 0;
  } finally {
    await database.close();
  }
}

process.exitCode = await main();
