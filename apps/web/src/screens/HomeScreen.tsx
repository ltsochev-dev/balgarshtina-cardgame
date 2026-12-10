import { roomCodeInputSchema } from '@balgarshtina/protocol';
import { type FormEvent, useState } from 'react';
import { PromptCard } from '@/components/Cards';
import { CenteredScreen } from '@/components/Screen';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { navigate, roomPath } from '@/lib/router';
import { localStore } from '@/lib/storage';

const SAMPLE_PROMPT = {
  id: 'sample',
  text: 'Ремонтът на пътя се бави вече 12 години заради ___.',
  pick: 1,
  draw: 0,
};

export function HomeScreen() {
  const [code, setCode] = useState('');
  const [invalid, setInvalid] = useState(false);
  const recentRoom = localStore.recentRooms()[0];

  const join = (event: FormEvent) => {
    event.preventDefault();
    const parsed = roomCodeInputSchema.safeParse(code);
    if (!parsed.success) {
      setInvalid(true);
      return;
    }
    navigate(roomPath(parsed.data));
  };

  return (
    <CenteredScreen>
      <section className="flex flex-col items-center gap-6 text-center">
        <PromptCard prompt={SAMPLE_PROMPT} fills={['Баба ми на дискотека']} className="-rotate-3" />
        <div className="flex flex-col gap-2">
          <h1 className="m-0 font-display text-3xl font-extrabold md:text-4xl">Българщина</h1>
          <p className="m-0 text-muted">
            Парти игра с карти за приятели. Всеки рунд един е съдия, останалите хвърлят най-смешния
            отговор.
          </p>
        </div>
      </section>

      <Button className="w-full" onClick={() => navigate('/new')}>
        Създай игра
      </Button>

      <div className="flex items-center gap-3 text-xs font-bold tracking-widest text-muted">
        <span className="h-px flex-1 bg-border" />
        ИЛИ ВЛЕЗ С КОД
        <span className="h-px flex-1 bg-border" />
      </div>

      <form onSubmit={join} className="flex gap-2">
        <Input
          aria-label="Код на стаята"
          aria-invalid={invalid}
          placeholder="КОД"
          value={code}
          maxLength={4}
          autoCapitalize="characters"
          autoComplete="off"
          spellCheck={false}
          className="text-center font-display text-xl font-bold tracking-[0.3em] uppercase"
          onChange={(event) => {
            setInvalid(false);
            setCode(event.target.value.toUpperCase());
          }}
        />
        <Button type="submit" variant="outline" disabled={code.trim().length !== 4}>
          Влез
        </Button>
      </form>
      {invalid && <p className="-mt-4 text-sm text-danger">Кодът е от 4 латински букви.</p>}

      {recentRoom && (
        <Button variant="ghost" size="md" onClick={() => navigate(roomPath(recentRoom))}>
          Върни се в стая <span className="tracking-[0.12em]">{recentRoom}</span>
        </Button>
      )}
    </CenteredScreen>
  );
}
