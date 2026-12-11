import type { FirstJudge } from '@balgarshtina/protocol';
import { ChevronDown } from 'lucide-react';
import { useId } from 'react';
import { type FirstJudgeOption, firstJudgeValue, parseFirstJudge } from '@/lib/first-judge';

export function FirstJudgePicker({
  value,
  options,
  onChange,
}: {
  value: FirstJudge;
  options: readonly FirstJudgeOption[];
  onChange: (firstJudge: FirstJudge) => void;
}) {
  const id = useId();
  return (
    <div className="flex items-center justify-between gap-4 rounded-2xl border border-border bg-surface px-4 py-3">
      <label htmlFor={id} className="flex flex-col gap-0.5">
        <span className="font-semibold">Първи съдия</span>
        <span className="text-sm text-muted">След това съдията се сменя по ред</span>
      </label>
      <div className="relative max-w-[50%] min-w-0">
        <select
          id={id}
          value={firstJudgeValue(value)}
          onChange={(event) => onChange(parseFirstJudge(event.target.value))}
          className="h-11 w-full min-w-0 appearance-none truncate rounded-button border border-border bg-background pr-9 pl-3 text-base text-foreground focus:border-accent focus:outline-none"
        >
          {options.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
        <ChevronDown
          aria-hidden
          className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-muted"
        />
      </div>
    </div>
  );
}
