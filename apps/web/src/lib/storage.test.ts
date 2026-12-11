import { describe, expect, it } from 'vitest';
import { createLocalStore, MAX_STORED_SESSIONS, memoryStorage } from './storage';

function store() {
  let clock = 0;
  const storage = memoryStorage();
  return { storage, local: createLocalStore(storage, () => ++clock) };
}

describe('createLocalStore', () => {
  it('remembers a seat per room', () => {
    const { local } = store();
    local.saveSession('KQZP', { playerId: 'p1', playerToken: 'tok' });
    expect(local.session('KQZP')).toMatchObject({ playerId: 'p1', playerToken: 'tok' });
    expect(local.session('ABCD')).toBeNull();
    local.forgetSession('KQZP');
    expect(local.session('KQZP')).toBeNull();
  });

  it('clears pending settings once they are sent, keeping the seat', () => {
    const { local } = store();
    local.saveSession('KQZP', {
      playerId: 'p1',
      playerToken: 'tok',
      pendingSettings: { packIds: ['1'], nsfw: true },
    });
    expect(local.session('KQZP')?.pendingSettings).toEqual({ packIds: ['1'], nsfw: true });
    local.clearPendingSettings('KQZP');
    expect(local.session('KQZP')).toMatchObject({ playerToken: 'tok' });
    expect(local.session('KQZP')?.pendingSettings).toBeUndefined();
  });

  it('keeps only the newest rooms and lists them newest first', () => {
    const { local } = store();
    for (let i = 0; i < MAX_STORED_SESSIONS + 2; i++) {
      local.saveSession(`R${String(i).padStart(3, '0')}`, { playerId: 'p', playerToken: 't' });
    }
    const rooms = local.recentRooms();
    expect(rooms).toHaveLength(MAX_STORED_SESSIONS);
    expect(rooms[0]).toBe(`R${String(MAX_STORED_SESSIONS + 1).padStart(3, '0')}`);
    expect(local.session('R000')).toBeNull();
  });

  it('ignores corrupt data and remembers the nickname', () => {
    const { storage, local } = store();
    storage.setItem('balgarshtina.sessions', '{not json');
    expect(local.session('KQZP')).toBeNull();
    expect(local.nickname()).toBe('');
    local.saveNickname('Мария');
    expect(local.nickname()).toBe('Мария');
  });

  it('remembers whether quick phrases are muted', () => {
    const { local } = store();
    expect(local.phrasesMuted()).toBe(false);
    local.savePhrasesMuted(true);
    expect(local.phrasesMuted()).toBe(true);
    local.savePhrasesMuted(false);
    expect(local.phrasesMuted()).toBe(false);
  });
});
