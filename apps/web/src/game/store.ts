import type {
  ClientAction,
  PlayerId,
  PlayerView,
  QuickPhrase,
  RoomEvent,
  ServerMessage,
} from '@balgarshtina/protocol';
import { create } from 'zustand';
import { errorMessage } from '@/lib/messages';
import { localStore } from '@/lib/storage';
import { toast } from '@/lib/toasts';
import { watcherView } from '@/lib/watch';
import { type ConnectionStatus, RoomConnection, socketUrl, watchSocketUrl } from './connection';
import { clearPhrases, markPhraseSent, showPhrase } from './phrases';

interface RoomStore {
  code: string | null;
  status: ConnectionStatus;
  closeCode: number | null;
  /** On the TV this is the public view with nobody as "me" (`watcherView`). */
  view: PlayerView | null;
  watching: boolean;
  watchers: number;
  version: number;
  /** Nicknames seen in this room; events about departed players arrive after the state without them. */
  names: Record<PlayerId, string>;
  connection: RoomConnection | null;
}

const initialState: RoomStore = {
  code: null,
  status: 'connecting',
  closeCode: null,
  view: null,
  watching: false,
  watchers: 0,
  version: 0,
  names: {},
  connection: null,
};

export const useRoomStore = create<RoomStore>(() => initialState);

export function sendAction(action: ClientAction): boolean {
  const { connection } = useRoomStore.getState();
  const sent = connection?.send(action) ?? null;
  if (sent === null) toast('Няма връзка. Свързваме се отново…', 'error');
  return sent !== null;
}

export function sendPhrase(phraseId: QuickPhrase): boolean {
  const { connection } = useRoomStore.getState();
  const sent = connection?.sendPhrase(phraseId) ?? null;
  if (sent === null) toast('Няма връзка. Свързваме се отново…', 'error');
  else markPhraseSent(Date.now());
  return sent !== null;
}

function eventToast(event: RoomEvent, store: RoomStore): void {
  const name = (playerId: PlayerId) => store.names[playerId] ?? 'Някой';
  const isMe = (playerId: PlayerId) => store.view?.playerId === playerId;
  switch (event.type) {
    case 'playerJoined':
      if (!isMe(event.playerId)) toast(`${name(event.playerId)} влезе в стаята`);
      break;
    case 'playerLeft':
      toast(`${name(event.playerId)} напусна`);
      break;
    case 'playerKicked':
      if (!isMe(event.playerId)) toast(`${name(event.playerId)} беше изгонен`);
      break;
    case 'hostChanged':
      toast(
        isMe(event.playerId) ? 'Вече ти си домакин' : `${name(event.playerId)} е новият домакин`,
      );
      break;
    case 'handSwapped':
      toast(
        isMe(event.playerId)
          ? 'Смени картите си (−1 точка)'
          : `${name(event.playerId)} смени картите си (−1 точка)`,
      );
      break;
    case 'roundSkipped':
      toast('Рундът беше пропуснат');
      break;
    default:
      break;
  }
}

function applyPendingSettings(code: string, view: PlayerView): void {
  const pending = localStore.session(code)?.pendingSettings;
  if (!pending || view.phase !== 'lobby') return;
  const meHost = view.players.some((player) => player.id === view.playerId && player.isHost);
  if (!meHost) return;
  if (sendAction({ type: 'updateSettings', settings: pending })) {
    localStore.clearPendingSettings(code);
  }
}

function showView(view: PlayerView, version: number): void {
  const names = { ...useRoomStore.getState().names };
  for (const player of view.players) names[player.id] = player.nickname;
  useRoomStore.setState({ view, version, names });
}

function handleMessage(code: string, message: ServerMessage): void {
  switch (message.t) {
    case 'state':
      showView(message.view, message.version);
      applyPendingSettings(code, message.view);
      break;
    case 'publicState':
      showView(watcherView(message.view), message.version);
      break;
    case 'watchers':
      useRoomStore.setState({ watchers: message.count });
      break;
    case 'error':
      toast(errorMessage(message.code), 'error');
      break;
    case 'event':
      if (message.event.type === 'phrase')
        showPhrase(message.event.playerId, message.event.phraseId);
      else eventToast(message.event, useRoomStore.getState());
      break;
    case 'ack':
      break;
  }
}

/** Opens the room's socket as a player; returns the cleanup that closes it. */
export function openRoom(code: string, playerToken: string): () => void {
  return open(code, socketUrl(window.location, code, playerToken), false);
}

/** Opens the room's socket as a watcher (the TV view); returns the cleanup that closes it. */
export function watchRoom(code: string): () => void {
  return open(code, watchSocketUrl(window.location, code), true);
}

function open(code: string, url: string, watching: boolean): () => void {
  const connection = new RoomConnection(url, {
    message: (message) => handleMessage(code, message),
    status: (status, closeCode) => useRoomStore.setState({ status, closeCode }),
  });
  clearPhrases();
  useRoomStore.setState({ ...initialState, code, connection, watching });
  connection.connect();

  const retry = () => connection.retryNow();
  const retryWhenVisible = () => {
    if (document.visibilityState === 'visible') retry();
  };
  window.addEventListener('online', retry);
  document.addEventListener('visibilitychange', retryWhenVisible);

  return () => {
    window.removeEventListener('online', retry);
    document.removeEventListener('visibilitychange', retryWhenVisible);
    connection.dispose();
    if (useRoomStore.getState().connection === connection) {
      useRoomStore.setState(initialState);
      clearPhrases();
    }
  };
}

export function reconnectRoom(): void {
  useRoomStore.getState().connection?.retryNow();
}
