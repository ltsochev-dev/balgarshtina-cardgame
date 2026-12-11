import { PHRASE_COOLDOWN_MS, QUICK_PHRASES } from '@balgarshtina/protocol';
import { MessageCircle } from 'lucide-react';
import { useEffect, useId, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogTrigger } from '@/components/ui/dialog';
import { Switch } from '@/components/ui/switch';
import { setPhrasesMuted, usePhraseStore } from '@/game/phrases';
import { sendPhrase } from '@/game/store';
import { PHRASE_TEXT, phraseCooldownLeft } from '@/lib/phrases';

function useCooldownLeft(): number {
  const lastSentAt = usePhraseStore((store) => store.lastSentAt);
  const [now, setNow] = useState(() => Date.now());
  const left = phraseCooldownLeft(lastSentAt, now, PHRASE_COOLDOWN_MS);
  useEffect(() => {
    if (lastSentAt === null) return;
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 250);
    const stop = setTimeout(() => clearInterval(timer), PHRASE_COOLDOWN_MS + 300);
    return () => {
      clearInterval(timer);
      clearTimeout(stop);
    };
  }, [lastSentAt]);
  return left;
}

/** The 💬 button in the table's header: a sheet of fixed phrases, never free text. */
export function PhraseButton() {
  const [open, setOpen] = useState(false);
  const muted = usePhraseStore((store) => store.muted);
  const cooldown = useCooldownLeft();
  const muteId = useId();

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          aria-label="Бързи реплики"
          className="md:border md:border-border"
        >
          <MessageCircle className="size-5" />
        </Button>
      </DialogTrigger>
      <DialogContent title="Кажи нещо на масата">
        <div className="grid grid-cols-2 gap-2">
          {QUICK_PHRASES.map((phraseId) => (
            <Button
              key={phraseId}
              variant="outline"
              size="md"
              className="h-12 whitespace-normal text-[15px]"
              disabled={cooldown > 0}
              onClick={() => {
                if (sendPhrase(phraseId)) setOpen(false);
              }}
            >
              {PHRASE_TEXT[phraseId]}
            </Button>
          ))}
        </div>
        <p className="m-0 min-h-5 text-center text-sm text-muted" aria-live="polite">
          {cooldown > 0 ? `Следваща реплика след ${Math.ceil(cooldown / 1000)} с` : ''}
        </p>
        <div className="flex items-center justify-between gap-4 rounded-2xl border border-border px-4 py-3">
          <label htmlFor={muteId} className="flex flex-col gap-0.5">
            <span className="font-semibold">Скрий репликите на другите</span>
            <span className="text-sm text-muted">Само на това устройство</span>
          </label>
          <Switch id={muteId} checked={muted} onCheckedChange={setPhrasesMuted} />
        </div>
      </DialogContent>
    </Dialog>
  );
}
