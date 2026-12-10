import { SquarePen } from 'lucide-react';
import type { ReactNode } from 'react';
import { Logo } from '@/components/Logo';
import { Button } from '@/components/ui/button';
import { openSuggestCard } from '@/lib/card-suggestion';
import { navigate } from '@/lib/router';

/** A centred single-column page for home, create, join and the error states. */
export function CenteredScreen({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="flex h-14 shrink-0 items-center justify-between gap-3 border-b border-border pr-2 pl-4 md:h-16 md:px-6">
        <a
          href="/"
          onClick={(event) => {
            event.preventDefault();
            navigate('/');
          }}
          className="text-foreground no-underline"
        >
          <Logo className="text-base md:text-xl" />
        </a>
        <Button variant="ghost" size="md" onClick={openSuggestCard}>
          <SquarePen className="size-4" />
          Предложи карта
        </Button>
      </header>
      <main className="mx-auto flex w-full max-w-lg flex-1 flex-col gap-5 px-4 py-5 md:py-10">
        {children}
      </main>
    </div>
  );
}

export function MessageScreen({
  title,
  text,
  action,
}: {
  title: string;
  text?: string;
  action?: ReactNode;
}) {
  return (
    <CenteredScreen>
      <div className="flex flex-1 flex-col items-center justify-center gap-4 text-center">
        <h1 className="m-0 font-display text-2xl font-bold">{title}</h1>
        {text && <p className="m-0 text-muted">{text}</p>}
        {action ?? (
          <Button variant="outline" onClick={() => navigate('/')}>
            Към началото
          </Button>
        )}
      </div>
    </CenteredScreen>
  );
}

export function Spinner({ label }: { label: string }) {
  return (
    <div
      className="flex flex-1 flex-col items-center justify-center gap-4 text-muted"
      role="status"
    >
      <span className="size-8 animate-spin rounded-full border-3 border-border border-t-accent" />
      {label}
    </div>
  );
}
