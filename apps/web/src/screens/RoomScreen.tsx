import { type RoomInfoResponse, WS_CLOSE } from '@balgarshtina/protocol';
import { type FormEvent, useCallback, useEffect, useState } from 'react';
import { checkNickname, NicknameField } from '@/components/NicknameField';
import { PhraseBubbles } from '@/components/PhraseBubbles';
import { CenteredScreen, MessageScreen, Spinner } from '@/components/Screen';
import { Button } from '@/components/ui/button';
import { openRoom, reconnectRoom, useRoomStore } from '@/game/store';
import { api, errorCodeOf } from '@/lib/api';
import { type ClientErrorCode, errorMessage, plural } from '@/lib/messages';
import { navigate } from '@/lib/router';
import { localStore, type RoomSession } from '@/lib/storage';
import { GameScreen } from './GameScreen';
import { LobbyScreen } from './LobbyScreen';

type InfoState =
  | { status: 'loading' }
  | { status: 'ready'; info: RoomInfoResponse }
  | { status: 'error'; code: ClientErrorCode };

function phaseNote(info: Extract<RoomInfoResponse, { exists: true }>): string {
  const players = plural(info.playerCount, 'играч', 'играчи');
  return info.phase === 'lobby'
    ? `${players} чакат в лобито.`
    : `Играта тече (${players}). Влизаш с пълна ръка от следващия рунд.`;
}

function JoinScreen({
  code,
  onJoined,
}: {
  code: string;
  onJoined: (session: RoomSession) => void;
}) {
  const [info, setInfo] = useState<InfoState>({ status: 'loading' });
  const [nickname, setNickname] = useState(() => localStore.nickname());
  const [nicknameError, setNicknameError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    let active = true;
    api.roomInfo(code).then(
      (result) => active && setInfo({ status: 'ready', info: result }),
      (error: unknown) => active && setInfo({ status: 'error', code: errorCodeOf(error) }),
    );
    return () => {
      active = false;
    };
  }, [code]);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const checked = checkNickname(nickname);
    if (!checked.ok) {
      setNicknameError(checked.error);
      return;
    }
    setSubmitting(true);
    setFormError(null);
    try {
      const joined = await api.joinRoom(code, checked.nickname);
      localStore.saveNickname(checked.nickname);
      onJoined(localStore.saveSession(code, joined));
    } catch (error) {
      const errorCode = errorCodeOf(error);
      if (errorCode === 'NICKNAME_TAKEN') setNicknameError(errorMessage(errorCode));
      else setFormError(errorMessage(errorCode));
      setSubmitting(false);
    }
  };

  if (info.status === 'loading') {
    return (
      <CenteredScreen>
        <Spinner label="Търсим стаята…" />
      </CenteredScreen>
    );
  }
  if (info.status === 'error') {
    return <MessageScreen title="Нещо се обърка" text={errorMessage(info.code)} />;
  }
  if (!info.info.exists) {
    return (
      <MessageScreen
        title={`Няма стая ${code}`}
        text="Провери кода или помоли домакина за нов линк."
      />
    );
  }
  const room = info.info;
  const full = room.playerCount >= room.maxPlayers;

  return (
    <CenteredScreen>
      <div className="flex flex-col gap-2">
        <span className="text-xs font-bold tracking-widest text-muted">ПОКАНА</span>
        <h1 className="m-0 font-display text-2xl font-bold md:text-3xl">
          Влез в стая <span className="tracking-[0.12em] text-accent">{code}</span>
        </h1>
        <p className="m-0 text-muted">{full ? 'Стаята е пълна.' : phaseNote(room)}</p>
      </div>
      <form onSubmit={submit} className="flex flex-col gap-5">
        <NicknameField
          value={nickname}
          autoFocus
          error={nicknameError}
          onChange={(value) => {
            setNickname(value);
            setNicknameError(null);
          }}
        />
        {formError && <p className="m-0 text-sm text-danger">{formError}</p>}
        <Button type="submit" className="w-full" disabled={submitting || full}>
          {submitting ? 'Влизаме…' : 'Влез в играта'}
        </Button>
      </form>
    </CenteredScreen>
  );
}

function ConnectedRoom({
  code,
  session,
  onSessionLost,
}: {
  code: string;
  session: RoomSession;
  onSessionLost: () => void;
}) {
  const status = useRoomStore((store) => store.status);
  const closeCode = useRoomStore((store) => store.closeCode);
  const view = useRoomStore((store) => store.view);

  useEffect(() => openRoom(code, session.playerToken), [code, session.playerToken]);

  const ended = status === 'closed' ? closeCode : null;
  useEffect(() => {
    if (ended === null || ended === WS_CLOSE.REPLACED) return;
    localStore.forgetSession(code);
    if (ended === WS_CLOSE.LEFT) navigate('/', { replace: true });
    if (ended === WS_CLOSE.UNAUTHORIZED) onSessionLost();
  }, [code, ended, onSessionLost]);

  switch (ended) {
    case WS_CLOSE.REPLACED:
      return (
        <MessageScreen
          title="Играта е отворена другаде"
          text="Влезе в тази стая от друг раздел или устройство."
          action={<Button onClick={reconnectRoom}>Играй тук</Button>}
        />
      );
    case WS_CLOSE.KICKED:
      return (
        <MessageScreen
          title="Домакинът те изгони"
          text="Можеш да влезеш пак с линка, ако те поканят."
        />
      );
    case WS_CLOSE.ROOM_NOT_FOUND:
      return (
        <MessageScreen title={`Няма стая ${code}`} text="Стаята е затворена или кодът е грешен." />
      );
    case WS_CLOSE.ROOM_CLOSED:
      return <MessageScreen title="Стаята беше затворена" />;
    case WS_CLOSE.LEFT:
    case WS_CLOSE.UNAUTHORIZED:
      return null;
    default:
      break;
  }

  if (!view) {
    return (
      <CenteredScreen>
        <Spinner
          label={
            status === 'reconnecting' ? 'Връзката прекъсна. Свързваме се отново…' : 'Свързване…'
          }
        />
      </CenteredScreen>
    );
  }

  return (
    <>
      {status !== 'open' && (
        <div
          role="status"
          className="fixed inset-x-0 bottom-0 z-40 bg-danger px-4 py-2 text-center text-sm font-bold text-background"
        >
          Връзката прекъсна. Свързваме се отново…
        </div>
      )}
      {view.phase === 'lobby' ? (
        <LobbyScreen code={code} view={view} />
      ) : (
        <GameScreen code={code} view={view} />
      )}
      <PhraseBubbles myId={view.playerId} />
    </>
  );
}

export function RoomScreen({ code }: { code: string }) {
  const [session, setSession] = useState(() => localStore.session(code));
  const forgetSession = useCallback(() => setSession(null), []);

  useEffect(() => {
    setSession(localStore.session(code));
  }, [code]);

  if (!session) return <JoinScreen code={code} onJoined={setSession} />;
  return <ConnectedRoom code={code} session={session} onSessionLost={forgetSession} />;
}
