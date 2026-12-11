// zod schemas shared by server and client. See docs/protocol.md.
import { z } from 'zod';

export * from './card-request';
export * from './constants';
export * from './errors';
export * from './game';
export * from './http';
export * from './nickname';
export * from './pack-file';
export * from './phrases';
export * from './room';
export * from './ws';

export const healthResponseSchema = z.object({ ok: z.literal(true) });
export type HealthResponse = z.infer<typeof healthResponseSchema>;
