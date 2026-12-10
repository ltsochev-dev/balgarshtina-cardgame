import type { Locale, PackSummary } from '@balgarshtina/protocol';
import { useEffect, useState } from 'react';
import { api, errorCodeOf } from '@/lib/api';
import type { ClientErrorCode } from '@/lib/messages';

export type PacksState =
  | { status: 'loading' }
  | { status: 'ready'; packs: PackSummary[] }
  | { status: 'error'; code: ClientErrorCode };

const cache = new Map<Locale, Promise<PackSummary[]>>();

function loadPacks(locale: Locale): Promise<PackSummary[]> {
  let pending = cache.get(locale);
  if (!pending) {
    pending = api.packs(locale);
    pending.catch(() => cache.delete(locale));
    cache.set(locale, pending);
  }
  return pending;
}

export function usePacks(locale: Locale): PacksState {
  const [state, setState] = useState<PacksState>({ status: 'loading' });
  useEffect(() => {
    let active = true;
    setState({ status: 'loading' });
    loadPacks(locale).then(
      (packs) => active && setState({ status: 'ready', packs }),
      (error: unknown) => active && setState({ status: 'error', code: errorCodeOf(error) }),
    );
    return () => {
      active = false;
    };
  }, [locale]);
  return state;
}
