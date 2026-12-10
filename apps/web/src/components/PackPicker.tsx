import type { PackSummary } from '@balgarshtina/protocol';
import { useId } from 'react';
import { Checkbox } from '@/components/ui/checkbox';
import { Switch } from '@/components/ui/switch';
import { usablePackIds } from '@/lib/packs';
import { cn } from '@/lib/utils';

export function NsfwToggle({
  checked,
  onChange,
  disabled = false,
}: {
  checked: boolean;
  onChange: (nsfw: boolean) => void;
  disabled?: boolean;
}) {
  const id = useId();
  return (
    <div className="flex items-center justify-between gap-4 rounded-2xl border border-border bg-surface px-4 py-3">
      <label htmlFor={id} className="flex flex-col gap-0.5">
        <span className="font-semibold">Карти 18+</span>
        <span className="text-sm text-muted">Цинични и мръсни карти, и тестетата с тях</span>
      </label>
      <Switch id={id} checked={checked} onCheckedChange={onChange} disabled={disabled} />
    </div>
  );
}

export function PackPicker({
  packs,
  selectedIds,
  nsfw,
  onChange,
  disabled = false,
}: {
  packs: readonly PackSummary[];
  selectedIds: readonly string[];
  nsfw: boolean;
  onChange: (packIds: string[]) => void;
  disabled?: boolean;
}) {
  const baseId = useId();
  const toggle = (packId: string, checked: boolean) => {
    const next = checked
      ? [...selectedIds, packId]
      : selectedIds.filter((selectedId) => selectedId !== packId);
    onChange(usablePackIds(packs, next, nsfw));
  };

  if (packs.length === 0) {
    return <p className="text-sm text-muted">Няма налични тестета.</p>;
  }

  return (
    <ul className="flex flex-col gap-2">
      {packs.map((pack) => {
        const locked = pack.nsfw && !nsfw;
        const checked = !locked && selectedIds.includes(pack.id);
        const inputId = `${baseId}-${pack.id}`;
        return (
          <li key={pack.id}>
            <label
              htmlFor={inputId}
              className={cn(
                'flex items-center gap-3 rounded-2xl border px-4 py-3 transition-colors',
                checked ? 'border-accent/60 bg-raised' : 'border-border',
                (locked || disabled) && 'opacity-60',
                !locked && !disabled && 'cursor-pointer',
              )}
            >
              <Checkbox
                id={inputId}
                checked={checked}
                disabled={locked || disabled}
                onCheckedChange={(value) => toggle(pack.id, value === true)}
              />
              <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="flex items-center gap-2 font-semibold">
                  {pack.name}
                  {pack.nsfw && (
                    <span className="rounded-full bg-danger px-1.5 py-0.5 text-[10px] font-extrabold text-background">
                      18+
                    </span>
                  )}
                </span>
                <span className="text-sm text-muted">
                  {locked
                    ? 'Включи „Карти 18+“, за да го избереш'
                    : `${pack.promptCount} черни · ${pack.responseCount} бели карти`}
                </span>
                {pack.description && !locked && (
                  <span className="text-sm text-muted">{pack.description}</span>
                )}
              </span>
            </label>
          </li>
        );
      })}
    </ul>
  );
}
