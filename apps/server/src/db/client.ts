import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import * as schema from './schema';

export type Database = ReturnType<typeof createDatabase>['db'];

export function createDatabase(databaseUrl: string, onIdleClientError: (err: Error) => void) {
  const pool = new Pool({ connectionString: databaseUrl });
  // Neon closes idle connections; without a listener the pool's 'error' event would crash the process.
  pool.on('error', onIdleClientError);
  const db = drizzle({ client: pool, schema });
  return { db, close: () => pool.end() };
}
