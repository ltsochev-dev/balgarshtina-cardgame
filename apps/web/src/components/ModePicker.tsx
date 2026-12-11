import type { GameMode } from '@balgarshtina/protocol';
import { cn } from '@/lib/utils';

export const GAME_MODES: readonly { value: GameMode; title: string; description: string }[] = [
  { value: 'judge', title: 'Със съдия', description: 'Всеки рунд един съдия избира победителя' },
  {
    value: 'vote',
    title: 'Всички гласуват',
    description: 'Без съдия: всички играят и гласуват за чужда карта',
  },
];

export function modeTitle(mode: GameMode): string {
  return GAME_MODES.find((option) => option.value === mode)?.title ?? mode;
}

export function ModePicker({
  value,
  onChange,
}: {
  value: GameMode;
  onChange: (mode: GameMode) => void;
}) {
  return (
    <fieldset className="m-0 flex flex-col gap-2 border-none p-0">
      <legend className="mb-2 p-0 font-semibold">Режим</legend>
      <div className="grid grid-cols-2 gap-2">
        {GAME_MODES.map((option) => {
          const selected = option.value === value;
          return (
            <label
              key={option.value}
              className={cn(
                'flex cursor-pointer flex-col gap-0.5 rounded-2xl border bg-surface px-4 py-3 has-focus-visible:border-accent',
                selected ? 'border-accent shadow-[0_0_0_1px_var(--color-accent)]' : 'border-border',
              )}
            >
              <input
                type="radio"
                name="game-mode"
                value={option.value}
                checked={selected}
                onChange={() => onChange(option.value)}
                className="sr-only"
              />
              <span className={cn('font-semibold', selected && 'text-accent')}>{option.title}</span>
              <span className="text-sm text-muted">{option.description}</span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}
