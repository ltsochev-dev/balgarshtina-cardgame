import type {
  ClientAction,
  GameEvent,
  PlayerId,
  PlayerView,
  ServerMessage,
} from '@balgarshtina/protocol';
import { create } from 'zustand';
import { errorMessage } from '@/lib/messages';
import { localStore } from '@/lib/storage';
import { toast } from '@/lib/toasts';
import { type ConnectionStatus, RoomConnection, socketUrl } from './connection';

interface RoomStore {
  code: string | null;
  status: ConnectionStatus;
  closeCode: number | null;
  view: PlayerView | null;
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

function eventToast(event: GameEvent, store: RoomStore): void {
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

function handleMessage(code: string, message: ServerMessage): void {
  switch (message.t) {
    case 'state': {
      const names = { ...useRoomStore.getState().names };
      for (const player of message.view.players) names[player.id] = player.nickname;
      useRoomStore.setState({ view: message.view, version: message.version, names });
      applyPendingSettings(code, message.view);
      break;
    }
    case 'error':
      toast(errorMessage(message.code), 'error');
      break;
    case 'event':
      eventToast(message.event, useRoomStore.getState());
      break;
    case 'ack':
      break;
  }
}

/** Opens the room's socket; returns the cleanup that closes it. */
export function openRoom(code: string, playerToken: string): () => void {
  const connection = new RoomConnection(socketUrl(window.location, code, playerToken), {
    message: (message) => handleMessage(code, message),
    status: (status, closeCode) => useRoomStore.setState({ status, closeCode }),
  });
  useRoomStore.setState({ ...initialState, code, connection });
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
    if (useRoomStore.getState().connection === connection) useRoomStore.setState(initialState);
  };
}

export function reconnectRoom(): void {
  useRoomStore.getState().connection?.retryNow();
}
