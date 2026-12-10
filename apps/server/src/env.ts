import { z } from 'zod';

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  HOST: z.string().default('0.0.0.0'),
  PORT: z.coerce.number().int().positive().default(3000),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  TRUST_PROXY: z.stringbool().default(false),
  DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
  WEB_DIST_DIR: z.string().min(1).optional(),
  /** Signs the admin session cookie. Without it /admin is not served. */
  ADMIN_COOKIE_SECRET: z.string().min(32).optional(),
  /** Bearer token for POST /api/cards/reload. Without it the route is not served. */
  CARD_RELOAD_TOKEN: z.string().min(32).optional(),
});

export type Env = z.infer<typeof envSchema>;

/** Validates environment variables; throws (and the server refuses to start) if any are invalid. */
export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  return envSchema.parse(source);
}
