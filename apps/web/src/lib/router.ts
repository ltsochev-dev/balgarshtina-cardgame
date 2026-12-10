import { roomCodeInputSchema } from '@balgarshtina/protocol';
import { useSyncExternalStore } from 'react';

export type Route =
  | { name: 'home' }
  | { name: 'create' }
  | { name: 'room'; code: string }
  | { name: 'notFound' };

export function matchRoute(pathname: string): Route {
  const path = pathname.replace(/\/+$/, '') || '/';
  if (path === '/') return { name: 'home' };
  if (path === '/new') return { name: 'create' };
  const code = roomCodeInputSchema.safeParse(path.slice(1));
  return code.success ? { name: 'room', code: code.data } : { name: 'notFound' };
}

export function roomPath(code: string): string {
  return `/${code}`;
}

export function roomUrl(code: string): string {
  return `${window.location.origin}${roomPath(code)}`;
}

const NAVIGATE_EVENT = 'app:navigate';

export function navigate(path: string, { replace = false }: { replace?: boolean } = {}): void {
  if (replace) window.history.replaceState(null, '', path);
  else window.history.pushState(null, '', path);
  window.dispatchEvent(new Event(NAVIGATE_EVENT));
}

function subscribe(onChange: () => void): () => void {
  window.addEventListener('popstate', onChange);
  window.addEventListener(NAVIGATE_EVENT, onChange);
  return () => {
    window.removeEventListener('popstate', onChange);
    window.removeEventListener(NAVIGATE_EVENT, onChange);
  };
}

export function usePathname(): string {
  return useSyncExternalStore(subscribe, () => window.location.pathname);
}
