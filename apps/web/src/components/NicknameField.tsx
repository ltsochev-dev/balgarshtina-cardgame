import { NICKNAME_MAX_LENGTH, nicknameSchema } from '@balgarshtina/protocol';
import { useId } from 'react';
import { Input } from '@/components/ui/input';

/** The normalized nickname, or the reason it can't be used. */
export function checkNickname(
  raw: string,
): { ok: true; nickname: string } | { ok: false; error: string } {
  const parsed = nicknameSchema.safeParse(raw);
  if (parsed.success) return { ok: true, nickname: parsed.data };
  if (raw.trim() === '') return { ok: false, error: 'Напиши име.' };
  if (raw.trim().length > NICKNAME_MAX_LENGTH) {
    return { ok: false, error: `Най-много ${NICKNAME_MAX_LENGTH} знака.` };
  }
  return { ok: false, error: "Само букви, цифри, интервали и . _ ' ! ? -" };
}

export function NicknameField({
  value,
  onChange,
  error,
  autoFocus = false,
}: {
  value: string;
  onChange: (value: string) => void;
  error: string | null;
  autoFocus?: boolean;
}) {
  const id = useId();
  const errorId = `${id}-error`;
  return (
    <div className="flex flex-col gap-2">
      <label htmlFor={id} className="font-semibold">
        Твоето име
      </label>
      <Input
        id={id}
        value={value}
        maxLength={NICKNAME_MAX_LENGTH + 5}
        autoComplete="nickname"
        autoFocus={autoFocus}
        placeholder="Как да те виждат другите"
        aria-invalid={error !== null}
        aria-describedby={error ? errorId : undefined}
        onChange={(event) => onChange(event.target.value)}
      />
      {error && (
        <p id={errorId} className="m-0 text-sm text-danger">
          {error}
        </p>
      )}
    </div>
  );
}
