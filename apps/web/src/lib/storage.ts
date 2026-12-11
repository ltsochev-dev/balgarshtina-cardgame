import { playerIdSchema, playerTokenSchema, settingsSchema } from '@balgarshtina/protocol';
import { z } from 'zod';

const SESSIONS_KEY = 'balgarshtina.sessions';
const NICKNAME_KEY = 'balgarshtina.nickname';
const PHRASES_MUTED_KEY = 'balgarshtina.phrasesMuted';
export const MAX_STORED_SESSIONS = 20;

const roomSessionSchema = z.object({
  playerId: playerIdSchema,
  playerToken: playerTokenSchema,
  savedAt: z.number(),
  pendingSettings: settingsSchema.partial().optional(),
});
export type RoomSession = z.infer<typeof roomSessionSchema>;

const sessionsSchema = z.record(z.string(), roomSessionSchema);
type Sessions = z.infer<typeof sessionsSchema>;

export type KeyValueStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

/**
 * What a browser remembers between visits. The token is what lets a player back into their
 * seat; the nickname only pre-fills the form. Storage failures (private mode, quota) are
 * swallowed: the game still works, it just forgets.
 */
export function createLocalStore(storage: KeyValueStorage, now: () => number = Date.now) {
  function readSessions(): Sessions {
    try {
      const parsed = sessionsSchema.safeParse(JSON.parse(storage.getItem(SESSIONS_KEY) ?? '{}'));
      return parsed.success ? parsed.data : {};
    } catch {
      return {};
    }
  }

  function writeSessions(sessions: Sessions): void {
    const newestFirst = Object.entries(sessions)
      .sort(([, a], [, b]) => b.savedAt - a.savedAt)
      .slice(0, MAX_STORED_SESSIONS);
    try {
      storage.setItem(SESSIONS_KEY, JSON.stringify(Object.fromEntries(newestFirst)));
    } catch {}
  }

  return {
    session(code: string): RoomSession | null {
      return readSessions()[code] ?? null;
    },

    saveSession(code: string, session: Omit<RoomSession, 'savedAt'>): RoomSession {
      const saved = { ...session, savedAt: now() };
      writeSessions({ ...readSessions(), [code]: saved });
      return saved;
    },

    clearPendingSettings(code: string): void {
      const sessions = readSessions();
      const session = sessions[code];
      if (!session?.pendingSettings) return;
      const { pendingSettings: _, ...rest } = session;
      writeSessions({ ...sessions, [code]: rest });
    },

    /** Room codes this browser has a seat in, newest first. */
    recentRooms(): string[] {
      return Object.entries(readSessions())
        .sort(([, a], [, b]) => b.savedAt - a.savedAt)
        .map(([code]) => code);
    },

    forgetSession(code: string): void {
      const { [code]: _, ...rest } = readSessions();
      writeSessions(rest);
    },

    nickname(): string {
      try {
        return storage.getItem(NICKNAME_KEY) ?? '';
      } catch {
        return '';
      }
    },

    saveNickname(nickname: string): void {
      try {
        storage.setItem(NICKNAME_KEY, nickname);
      } catch {}
    },

    /** Whether other players' quick phrases are hidden on this device. */
    phrasesMuted(): boolean {
      try {
        return storage.getItem(PHRASES_MUTED_KEY) === '1';
      } catch {
        return false;
      }
    },

    savePhrasesMuted(muted: boolean): void {
      try {
        if (muted) storage.setItem(PHRASES_MUTED_KEY, '1');
        else storage.removeItem(PHRASES_MUTED_KEY);
      } catch {}
    },
  };
}

export type LocalStore = ReturnType<typeof createLocalStore>;

export function memoryStorage(): KeyValueStorage {
  const memory = new Map<string, string>();
  return {
    getItem: (key) => memory.get(key) ?? null,
    setItem: (key, value) => void memory.set(key, value),
    removeItem: (key) => void memory.delete(key),
  };
}

function browserStorage(): KeyValueStorage {
  try {
    return window.localStorage;
  } catch {
    return memoryStorage();
  }
}

export const localStore: LocalStore = createLocalStore(
  typeof window === 'undefined' ? memoryStorage() : browserStorage(),
);
