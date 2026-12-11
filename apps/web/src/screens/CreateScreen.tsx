import type { FirstJudge, GameMode, PackSummary } from '@balgarshtina/protocol';
import { type FormEvent, useState } from 'react';
import { FirstJudgePicker } from '@/components/FirstJudgePicker';
import { ModePicker } from '@/components/ModePicker';
import { checkNickname, NicknameField } from '@/components/NicknameField';
import { NsfwToggle, PackPicker } from '@/components/PackPicker';
import { CenteredScreen, Spinner } from '@/components/Screen';
import { Button } from '@/components/ui/button';
import { usePacks } from '@/hooks/use-packs';
import { api, errorCodeOf } from '@/lib/api';
import { errorMessage } from '@/lib/messages';
import { defaultPackIds, usablePackIds } from '@/lib/packs';
import { navigate, roomPath } from '@/lib/router';
import { localStore } from '@/lib/storage';

const LOCALE = 'bg';

function CreateForm({ packs }: { packs: PackSummary[] }) {
  const [nickname, setNickname] = useState(() => localStore.nickname());
  const [nicknameError, setNicknameError] = useState<string | null>(null);
  const [packIds, setPackIds] = useState(() => defaultPackIds(packs));
  const [nsfw, setNsfw] = useState(false);
  const [mode, setMode] = useState<GameMode>('judge');
  const [firstJudge, setFirstJudge] = useState<FirstJudge>({ kind: 'host' });
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const chosenPackIds = usablePackIds(packs, packIds, nsfw);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const checked = checkNickname(nickname);
    if (!checked.ok) {
      setNicknameError(checked.error);
      return;
    }
    if (chosenPackIds.length === 0) return;
    setSubmitting(true);
    setFormError(null);
    try {
      const room = await api.createRoom({ nickname: checked.nickname, locale: LOCALE });
      localStore.saveNickname(checked.nickname);
      localStore.saveSession(room.code, {
        playerId: room.playerId,
        playerToken: room.playerToken,
        pendingSettings: { packIds: chosenPackIds, nsfw, firstJudge, mode },
      });
      navigate(roomPath(room.code), { replace: true });
    } catch (error) {
      setFormError(errorMessage(errorCodeOf(error)));
      setSubmitting(false);
    }
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-5">
      <NicknameField
        value={nickname}
        autoFocus={nickname === ''}
        error={nicknameError}
        onChange={(value) => {
          setNickname(value);
          setNicknameError(null);
        }}
      />

      <ModePicker value={mode} onChange={setMode} />

      {mode === 'judge' && (
        <FirstJudgePicker
          value={firstJudge}
          options={[
            { value: 'host', label: 'Аз' },
            { value: 'random', label: 'Случаен играч' },
          ]}
          onChange={setFirstJudge}
        />
      )}

      <section className="flex flex-col gap-3">
        <div className="flex flex-col gap-0.5">
          <h2 className="m-0 text-base font-semibold">Тестета</h2>
          <p className="m-0 text-sm text-muted">Можеш да ги смениш и в лобито.</p>
        </div>
        <NsfwToggle checked={nsfw} onChange={setNsfw} />
        <PackPicker packs={packs} selectedIds={chosenPackIds} nsfw={nsfw} onChange={setPackIds} />
      </section>

      {formError && <p className="m-0 text-sm text-danger">{formError}</p>}

      <div className="sticky bottom-0 -mx-4 -mb-5 border-t border-border bg-background/95 px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur md:-mb-10">
        <Button
          type="submit"
          className="w-full"
          disabled={submitting || chosenPackIds.length === 0}
        >
          {submitting
            ? 'Създаваме стаята…'
            : chosenPackIds.length === 0
              ? 'Избери поне едно тесте'
              : 'Създай стаята'}
        </Button>
      </div>
    </form>
  );
}

export function CreateScreen() {
  const packs = usePacks(LOCALE);
  return (
    <CenteredScreen>
      <h1 className="m-0 font-display text-2xl font-bold md:text-3xl">Нова игра</h1>
      {packs.status === 'loading' && <Spinner label="Зареждаме тестетата…" />}
      {packs.status === 'error' && <p className="text-danger">{errorMessage(packs.code)}</p>}
      {packs.status === 'ready' && <CreateForm packs={packs.packs} />}
    </CenteredScreen>
  );
}
