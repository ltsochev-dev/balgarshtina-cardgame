import { Copy, Link2, Share2, Tv } from 'lucide-react';
import { Button, buttonVariants } from '@/components/ui/button';
import { Dialog, DialogContent, DialogTrigger } from '@/components/ui/dialog';
import { roomAddress, roomUrl, tvPath } from '@/lib/router';
import { toast } from '@/lib/toasts';

async function copyLink(code: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(roomUrl(code));
    toast('Линкът е копиран', 'success');
  } catch {
    toast(`Сподели този линк: ${roomUrl(code)}`);
  }
}

function canShare(): boolean {
  return typeof navigator.share === 'function';
}

async function shareLink(code: string): Promise<void> {
  try {
    await navigator.share({
      title: 'Българщина',
      text: `Влез в играта ми с код ${code}`,
      url: roomUrl(code),
    });
  } catch {}
}

export function InvitePanel({ code }: { code: string }) {
  return (
    <div className="flex flex-col gap-4 rounded-3xl border border-border bg-surface p-5">
      <div className="flex flex-col gap-1">
        <span className="text-xs font-bold tracking-widest text-muted">КОД НА СТАЯТА</span>
        <span className="font-display text-4xl font-extrabold tracking-[0.2em] md:text-5xl">
          {code}
        </span>
      </div>
      <p className="m-0 text-sm text-muted">
        Изпрати линка на приятелите си или им кажи кода. Отварят го на телефон или компютър.
      </p>
      <div className="flex flex-wrap gap-2">
        <Button size="md" onClick={() => void copyLink(code)}>
          <Copy className="size-4" />
          Копирай линка
        </Button>
        {canShare() && (
          <Button size="md" variant="outline" onClick={() => void shareLink(code)}>
            <Share2 className="size-4" />
            Сподели
          </Button>
        )}
        <a
          href={tvPath(code)}
          target="_blank"
          rel="noopener"
          className={buttonVariants({ variant: 'outline', size: 'md' })}
        >
          <Tv className="size-4" />
          Отвори на телевизор
        </a>
      </div>
      <p className="m-0 text-sm text-muted">
        На телевизора отвори{' '}
        <span className="font-semibold text-foreground">{roomAddress(code)}/tv</span>
      </p>
    </div>
  );
}

export function InviteButton({ code, compact = false }: { code: string; compact?: boolean }) {
  return (
    <Dialog>
      <DialogTrigger asChild>
        {compact ? (
          <Button variant="ghost" size="icon" aria-label="Покани">
            <Link2 className="size-5" />
          </Button>
        ) : (
          <Button variant="outline" size="md">
            <Link2 className="size-4" />
            Покани
          </Button>
        )}
      </DialogTrigger>
      <DialogContent title="Покани приятели">
        <InvitePanel code={code} />
      </DialogContent>
    </Dialog>
  );
}
