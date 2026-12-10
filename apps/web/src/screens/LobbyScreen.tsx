import {
  MIN_PLAYERS,
  type PackSummary,
  type PlayerView,
  type Settings,
} from '@balgarshtina/protocol';
import { Minus, Plus } from 'lucide-react';
import { InvitePanel } from '@/components/Invite';
import { NsfwToggle, PackPicker } from '@/components/PackPicker';
import { PlayersList } from '@/components/PlayersList';
import { RoomHeader } from '@/components/RoomHeader';
import { Spinner } from '@/components/Screen';
import { Button } from '@/components/ui/button';
import { sendAction } from '@/game/store';
import { usePacks } from '@/hooks/use-packs';
import { errorMessage, plural } from '@/lib/messages';
import { effectivePackIds, usablePackIds } from '@/lib/packs';
import { me } from '@/lib/players';

const SCORE_LIMIT_MIN = 1;
const SCORE_LIMIT_MAX = 50;

function updateSettings(settings: Partial<Settings>): void {
  sendAction({ type: 'updateSettings', settings });
}

function ScoreLimit({ value, editable }: { value: number; editable: boolean }) {
  return (
    <div className="flex items-center justify-between gap-4 rounded-2xl border border-border bg-surface px-4 py-3">
      <div className="flex flex-col gap-0.5">
        <span className="font-semibold">Игра до</span>
        <span className="text-sm text-muted">Първият с толкова точки печели</span>
      </div>
      <div className="flex items-center gap-2">
        {editable && (
          <Button
            variant="outline"
            size="icon"
            aria-label="По-малко точки"
            disabled={value <= SCORE_LIMIT_MIN}
            onClick={() => updateSettings({ scoreLimit: value - 1 })}
          >
            <Minus className="size-4" />
          </Button>
        )}
        <span className="min-w-10 text-center font-display text-xl font-bold" aria-live="polite">
          {value}
        </span>
        {editable && (
          <Button
            variant="outline"
            size="icon"
            aria-label="Повече точки"
            disabled={value >= SCORE_LIMIT_MAX}
            onClick={() => updateSettings({ scoreLimit: value + 1 })}
          >
            <Plus className="size-4" />
          </Button>
        )}
      </div>
    </div>
  );
}

function SelectedPacks({ packs, packIds }: { packs: PackSummary[]; packIds: string[] }) {
  const chosen = packs.filter((pack) => packIds.includes(pack.id));
  return (
    <ul className="m-0 flex list-none flex-col gap-2 p-0">
      {chosen.map((pack) => (
        <li key={pack.id} className="rounded-2xl border border-border px-4 py-3">
          <span className="font-semibold">{pack.name}</span>
          <span className="block text-sm text-muted">
            {pack.promptCount} черни · {pack.responseCount} бели карти
          </span>
        </li>
      ))}
    </ul>
  );
}

function SettingsPanel({ view, amHost }: { view: PlayerView; amHost: boolean }) {
  const packsState = usePacks(view.settings.locale);
  const { nsfw, scoreLimit } = view.settings;

  return (
    <section className="flex flex-col gap-3">
      <h2 className="m-0 text-xs font-bold tracking-widest text-muted">НАСТРОЙКИ</h2>
      <ScoreLimit value={scoreLimit} editable={amHost} />
      {amHost ? (
        <NsfwToggle
          checked={nsfw}
          onChange={(next) => {
            if (packsState.status !== 'ready') return updateSettings({ nsfw: next });
            const current = effectivePackIds(packsState.packs, view.settings.packIds, nsfw);
            const packIds = usablePackIds(packsState.packs, current, next);
            updateSettings(packIds.length > 0 ? { nsfw: next, packIds } : { nsfw: next });
          }}
        />
      ) : (
        <div className="rounded-2xl border border-border px-4 py-3 text-sm text-muted">
          Карти 18+: <strong className="text-foreground">{nsfw ? 'да' : 'не'}</strong>
        </div>
      )}
      <h3 className="m-0 mt-2 text-sm font-semibold">Тестета</h3>
      {packsState.status === 'loading' && <Spinner label="Зареждаме тестетата…" />}
      {packsState.status === 'error' && (
        <p className="m-0 text-sm text-danger">{errorMessage(packsState.code)}</p>
      )}
      {packsState.status === 'ready' &&
        (amHost ? (
          <PackPicker
            packs={packsState.packs}
            nsfw={nsfw}
            selectedIds={effectivePackIds(packsState.packs, view.settings.packIds, nsfw)}
            onChange={(packIds) => {
              if (packIds.length > 0) updateSettings({ packIds });
            }}
          />
        ) : (
          <SelectedPacks
            packs={packsState.packs}
            packIds={effectivePackIds(packsState.packs, view.settings.packIds, nsfw)}
          />
        ))}
    </section>
  );
}

function StartBar({ view, amHost }: { view: PlayerView; amHost: boolean }) {
  const count = view.players.length;
  const missing = MIN_PLAYERS - count;
  const host = view.players.find((player) => player.isHost);
  if (!amHost) {
    return (
      <p className="m-0 text-center text-muted">
        Чакаме <strong className="text-foreground">{host?.nickname ?? 'домакина'}</strong> да
        започне играта.
      </p>
    );
  }
  return (
    <div className="flex flex-col gap-2">
      <Button
        className="w-full"
        disabled={missing > 0}
        onClick={() => sendAction({ type: 'startGame' })}
      >
        {missing > 0 ? `Нужни са още ${plural(missing, 'играч', 'играчи')}` : 'Започни играта'}
      </Button>
      {missing > 0 && (
        <p className="m-0 text-center text-sm text-muted">Играе се с поне {MIN_PLAYERS} души.</p>
      )}
    </div>
  );
}

export function LobbyScreen({ code, view }: { code: string; view: PlayerView }) {
  const amHost = me(view)?.isHost ?? false;
  return (
    <div className="flex min-h-dvh flex-col">
      <RoomHeader code={code} view={view} />
      <main className="mx-auto grid w-full max-w-5xl flex-1 gap-6 px-4 py-6 md:grid-cols-2 md:gap-10 md:px-6 md:py-10">
        <div className="flex flex-col gap-6">
          <div className="flex flex-col gap-1">
            <h1 className="m-0 font-display text-2xl font-bold md:text-3xl">Лоби</h1>
            <p className="m-0 text-muted">
              {amHost ? 'Покани приятели и избери тестетата.' : 'Чакаме всички да влязат.'}
            </p>
          </div>
          <InvitePanel code={code} />
          <PlayersList view={view} showScores={false} />
        </div>
        <div className="flex flex-col gap-6 md:pt-17">
          <SettingsPanel view={view} amHost={amHost} />
          <div className="sticky bottom-0 -mx-4 mt-auto border-t border-border bg-background/95 px-4 py-4 backdrop-blur md:static md:mx-0 md:border-none md:bg-transparent md:p-0">
            <StartBar view={view} amHost={amHost} />
          </div>
        </div>
      </main>
    </div>
  );
}
