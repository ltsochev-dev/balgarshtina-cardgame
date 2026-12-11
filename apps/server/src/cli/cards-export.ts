import { writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { exportPack } from '../cards/pack-export';
import { schemaUrlFrom } from '../cards/reload-client';
import { createDatabase } from '../db/client';
import { runMigrations } from '../db/migrate';
import { loadEnv } from '../env';

/** pnpm runs package scripts in apps/server; paths are meant relative to where the command was typed. */
const fromCaller = (path: string) => resolve(process.env.INIT_CWD ?? process.cwd(), path);

const USAGE = 'usage: pnpm --filter @balgarshtina/server cards:export <slug> [--out <file>]';

async function main(): Promise<number> {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: { out: { type: 'string' } },
  });
  const [slug] = positionals;
  if (!slug || positionals.length > 1) {
    console.error(USAGE);
    return 2;
  }
  const env = loadEnv();
  const database = createDatabase(env.DATABASE_URL, (err) => console.error(err));
  try {
    await runMigrations(database.db);
    const file = await exportPack(database.db, slug, {
      schemaUrl: schemaUrlFrom(process.env.CARD_RELOAD_URL),
    });
    if (!file) {
      console.error(`No pack "${slug}".`);
      return 1;
    }
    const json = `${JSON.stringify(file, null, 2)}\n`;
    if (values.out) {
      await writeFile(fromCaller(values.out), json);
      console.error(
        `Pack "${slug}" written to ${values.out}: ${file.prompts?.length ?? 0} prompts, ${file.responses?.length ?? 0} responses.`,
      );
    } else {
      process.stdout.write(json);
    }
    return 0;
  } finally {
    await database.close();
  }
}

process.exitCode = await main();
