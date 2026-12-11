import type { FirstJudge } from '@balgarshtina/protocol';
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
      <select
        id={id}
        value={firstJudgeValue(value)}
        onChange={(event) => onChange(parseFirstJudge(event.target.value))}
        className="h-11 max-w-[50%] min-w-0 rounded-button border border-border bg-background px-3 text-base text-foreground focus:border-accent focus:outline-none"
      >
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </div>
  );
}
