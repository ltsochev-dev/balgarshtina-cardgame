import { PACK_SCHEMA_PATH } from '@balgarshtina/protocol';

export type CardReloadOutcome = { ok: true; rooms: number } | { ok: false; message: string };

/** Asks a running server to reload its card catalog (`POST /api/cards/reload`). */
export async function requestCardReload(
  url: string,
  token: string,
  fetchFn: typeof fetch = fetch,
): Promise<CardReloadOutcome> {
  try {
    const response = await fetchFn(url, {
      method: 'POST',
      headers: { authorization: `Bearer ${token}` },
    });
    if (!response.ok) return { ok: false, message: `${url} answered ${response.status}` };
    const body = (await response.json()) as { rooms?: unknown };
    return { ok: true, rooms: typeof body.rooms === 'number' ? body.rooms : 0 };
  } catch (err) {
    return { ok: false, message: `${url}: ${err instanceof Error ? err.message : String(err)}` };
  }
}

/** The server's `pack.schema.json`, on the same origin as the reload URL. */
export function schemaUrlFrom(reloadUrl: string | undefined): string | undefined {
  if (!reloadUrl) return undefined;
  try {
    return new URL(PACK_SCHEMA_PATH, reloadUrl).href;
  } catch {
    return undefined;
  }
}
