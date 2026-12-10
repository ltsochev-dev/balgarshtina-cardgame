import {
  CARD_TEXT_MAX_LENGTH,
  type CardType,
  countBlanks,
  MAX_PROMPT_BLANKS,
  NICKNAME_MAX_LENGTH,
  normalizeCardText,
} from '@balgarshtina/protocol';
import { type FormEvent, useId, useRef, useState } from 'react';
import { PromptCard, ResponseFace } from '@/components/Cards';
import { checkNickname } from '@/components/NicknameField';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { api, errorCodeOf } from '@/lib/api';
import { checkCardText, insertBlank, useSuggestCardDialog } from '@/lib/card-suggestion';
import { errorMessage } from '@/lib/messages';
import { localStore } from '@/lib/storage';
import { toast } from '@/lib/toasts';
import { cn } from '@/lib/utils';

const TYPE_OPTIONS: { type: CardType; label: string; hint: string }[] = [
  { type: 'prompt', label: 'Черна карта', hint: 'Въпрос или изречение с празно място' },
  { type: 'response', label: 'Бяла карта', hint: 'Отговор, който пасва в празното място' },
];

function CardPreview({ type, text }: { type: CardType; text: string }) {
  const shown = normalizeCardText(text);
  if (type === 'prompt') {
    const pick = Math.min(Math.max(countBlanks(shown), 1), MAX_PROMPT_BLANKS);
    return (
      <PromptCard
        compact
        prompt={{ id: 'preview', text: shown || 'Тук ще е твоят въпрос с ___.', pick, draw: 0 }}
      />
    );
  }
  return (
    <div className="h-36 w-28 overflow-hidden rounded-2xl shadow-[0_18px_40px_rgba(0,0,0,.5)] md:h-40 md:w-32">
      <ResponseFace cards={[{ id: 'preview', text: shown || 'Тук ще е твоят отговор' }]} />
    </div>
  );
}

function SuggestCardForm({ onDone }: { onDone: () => void }) {
  const ids = useId();
  const textArea = useRef<HTMLTextAreaElement>(null);
  const [type, setType] = useState<CardType>('prompt');
  const [text, setText] = useState('');
  const [nsfw, setNsfw] = useState(false);
  const [authorName, setAuthorName] = useState(() => localStore.nickname());
  const [website, setWebsite] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const addBlank = () => {
    const field = textArea.current;
    const start = field?.selectionStart ?? text.length;
    const end = field?.selectionEnd ?? text.length;
    const next = insertBlank(text, start, end);
    setText(next.text);
    setError(null);
    requestAnimationFrame(() => {
      field?.focus();
      field?.setSelectionRange(next.caret, next.caret);
    });
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const checked = checkCardText(type, text);
    if (!checked.ok) {
      setError(checked.error);
      return;
    }
    const author = authorName.trim() === '' ? null : checkNickname(authorName);
    if (author && !author.ok) {
      setError(`Подпис: ${author.error}`);
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      await api.suggestCard({
        type,
        text: checked.text,
        nsfw,
        ...(author ? { authorName: author.nickname } : {}),
        ...(website ? { website } : {}),
      });
      toast('Благодарим! Картата чака одобрение.', 'success');
      onDone();
    } catch (err) {
      setError(errorMessage(errorCodeOf(err)));
      setSubmitting(false);
    }
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      <fieldset className="m-0 grid grid-cols-2 gap-2 border-0 p-0">
        <legend className="sr-only">Вид карта</legend>
        {TYPE_OPTIONS.map((option) => (
          <label
            key={option.type}
            className={cn(
              'flex cursor-pointer flex-col gap-0.5 rounded-2xl border px-3 py-2.5 transition-colors has-focus-visible:outline-2 has-focus-visible:outline-accent',
              type === option.type
                ? 'border-accent bg-accent/10'
                : 'border-border bg-surface hover:border-edge',
            )}
          >
            <input
              type="radio"
              name={`${ids}-type`}
              value={option.type}
              checked={type === option.type}
              onChange={() => {
                setType(option.type);
                setError(null);
              }}
              className="sr-only"
            />
            <span className="font-bold">{option.label}</span>
            <span className="text-xs text-muted">{option.hint}</span>
          </label>
        ))}
      </fieldset>

      <div className="flex flex-col gap-2">
        <div className="flex items-end justify-between gap-2">
          <label htmlFor={`${ids}-text`} className="font-semibold">
            Текст
          </label>
          {type === 'prompt' && (
            <Button size="sm" variant="outline" onClick={addBlank}>
              + празно място
            </Button>
          )}
        </div>
        <textarea
          id={`${ids}-text`}
          ref={textArea}
          value={text}
          rows={3}
          maxLength={CARD_TEXT_MAX_LENGTH + 20}
          placeholder={
            type === 'prompt' ? 'Ремонтът на пътя се бави заради ___.' : 'Баба ми на дискотека'
          }
          aria-invalid={error !== null}
          onChange={(event) => {
            setText(event.target.value);
            setError(null);
          }}
          className="w-full resize-none rounded-button border border-border bg-surface px-4 py-3 text-base text-foreground placeholder:text-muted/70 focus:border-accent focus:outline-none aria-invalid:border-danger"
        />
        <p className="m-0 flex justify-between gap-3 text-xs text-muted">
          <span>
            {type === 'prompt'
              ? `___ е празното място. До ${MAX_PROMPT_BLANKS} на карта.`
              : 'Пиши го така, че да пасне в изречение.'}
          </span>
          <span
            className={cn(normalizeCardText(text).length > CARD_TEXT_MAX_LENGTH && 'text-danger')}
          >
            {normalizeCardText(text).length}/{CARD_TEXT_MAX_LENGTH}
          </span>
        </p>
      </div>

      <div className="flex justify-center py-1">
        <CardPreview type={type} text={text} />
      </div>

      <div className="flex items-center justify-between gap-4 rounded-2xl border border-border bg-surface px-4 py-3">
        <label htmlFor={`${ids}-nsfw`} className="flex flex-col gap-0.5">
          <span className="font-semibold">Карта за 18+</span>
          <span className="text-sm text-muted">Цинична или мръсна</span>
        </label>
        <Switch id={`${ids}-nsfw`} checked={nsfw} onCheckedChange={setNsfw} />
      </div>

      <div className="flex flex-col gap-2">
        <label htmlFor={`${ids}-author`} className="font-semibold">
          Подпис <span className="font-normal text-muted">(по желание)</span>
        </label>
        <Input
          id={`${ids}-author`}
          value={authorName}
          maxLength={NICKNAME_MAX_LENGTH + 5}
          autoComplete="nickname"
          placeholder="Кой да знаем, че е измислил картата"
          onChange={(event) => {
            setAuthorName(event.target.value);
            setError(null);
          }}
        />
      </div>

      <div aria-hidden="true" className="absolute -left-[10000px] h-px w-px overflow-hidden">
        <label htmlFor={`${ids}-website`}>Уебсайт</label>
        <input
          id={`${ids}-website`}
          name="website"
          tabIndex={-1}
          autoComplete="off"
          value={website}
          onChange={(event) => setWebsite(event.target.value)}
        />
      </div>

      {error && (
        <p role="alert" className="m-0 text-sm text-danger">
          {error}
        </p>
      )}

      <Button type="submit" className="w-full" disabled={submitting}>
        {submitting ? 'Изпращаме…' : 'Изпрати за одобрение'}
      </Button>
    </form>
  );
}

/** Mounted once in App; any screen opens it with `openSuggestCard()`. */
export function SuggestCardDialog() {
  const open = useSuggestCardDialog((state) => state.open);
  const setOpen = useSuggestCardDialog((state) => state.setOpen);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent title="Предложи карта">
        <p className="m-0 -mt-2 text-sm text-muted">
          Ако харесаме картата, ще я добавим в някое тесте.
        </p>
        {open && <SuggestCardForm onDone={() => setOpen(false)} />}
      </DialogContent>
    </Dialog>
  );
}
