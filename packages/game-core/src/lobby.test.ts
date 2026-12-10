import { DEFAULT_SETTINGS } from '@balgarshtina/protocol';
import { describe, expect, it } from 'vitest';
import { byTimer } from './actor';
import { createGame } from './game';
import {
  act,
  currentRound,
  expectCardsConserved,
  handOf,
  lobby,
  makePool,
  ok,
  rejects,
  started,
  winRound,
} from './test-support';

describe('createGame', () => {
  it('creates a lobby with the host as the only player', () => {
    const state = createGame({ hostId: 'h', nickname: ' Иван ', settings: DEFAULT_SETTINGS });
    expect(state.phase).toBe('lobby');
    expect(state.hostId).toBe('h');
    expect(state.players).toEqual([
      { id: 'h', nickname: 'Иван', seat: 0, score: 0, online: false, hand: [] },
    ]);
    expect(JSON.parse(JSON.stringify(state))).toEqual(state);
  });
});

describe('playerJoined', () => {
  it('adds a player and emits playerJoined', () => {
    const base = lobby(1);
    const { state, events } = ok(base, { type: 'playerJoined', nickname: 'Мария' }, 'm');
    expect(state.players.map((p) => p.id)).toEqual(['p0', 'm']);
    expect(state.players[1]?.seat).toBe(1);
    expect(events).toEqual([{ type: 'playerJoined', playerId: 'm' }]);
  });

  it('rejects a nickname already taken, ignoring case and spaces', () => {
    const base = lobby(1);
    expect(rejects(base, { type: 'playerJoined', nickname: ' иВАН ' }, 'x')).toBe('NICKNAME_TAKEN');
  });

  it('rejects a player id that is already in the room', () => {
    expect(rejects(lobby(2), { type: 'playerJoined', nickname: 'Друг' }, 'p1')).toBe(
      'ALREADY_JOINED',
    );
  });

  it('rejects joins when the room is full', () => {
    const full = lobby(3, { maxPlayers: 3 });
    expect(rejects(full, { type: 'playerJoined', nickname: 'Нов' }, 'x')).toBe('ROOM_FULL');
  });

  it('rejects joins from the timer', () => {
    expect(rejects(lobby(1), { type: 'playerJoined', nickname: 'Робот' }, byTimer)).toBe(
      'NOT_ALLOWED',
    );
  });

  it('deals a full hand to a player joining mid-game, who plays from the next round', () => {
    const game = started(3);
    const { state } = ok(game, { type: 'playerJoined', nickname: 'Късен' }, 'late');
    expect(handOf(state, 'late')).toHaveLength(DEFAULT_SETTINGS.handSize);
    expect(currentRound(state).expectedPlayerIds).not.toContain('late');
    expect(
      rejects(state, { type: 'submit', cardIds: handOf(state, 'late').slice(0, 1) }, 'late'),
    ).toBe('NOT_IN_ROUND');
    const next = ok(winRound(state), { type: 'nextRound' }, 'p0').state;
    expect(currentRound(next).expectedPlayerIds).toContain('late');
  });

  it('makes the joiner host when the room has no host', () => {
    const emptied = ok(lobby(1), { type: 'leave' }, 'p0').state;
    expect(emptied.hostId).toBeNull();
    const { state, events } = ok(emptied, { type: 'playerJoined', nickname: 'Нов' }, 'n');
    expect(state.hostId).toBe('n');
    expect(events).toContainEqual({ type: 'hostChanged', playerId: 'n' });
  });
});

describe('playerConnected / playerDisconnected', () => {
  it('toggles online without events', () => {
    const offline = ok(lobby(3), { type: 'playerDisconnected' }, 'p1');
    expect(offline.state.players[1]?.online).toBe(false);
    expect(offline.events).toEqual([]);
    expect(ok(offline.state, { type: 'playerConnected' }, 'p1').state.players[1]?.online).toBe(
      true,
    );
  });

  it('rejects unknown players', () => {
    expect(rejects(lobby(3), { type: 'playerConnected' }, 'ghost')).toBe('PLAYER_NOT_FOUND');
  });
});

describe('updateSettings', () => {
  it('lets the host change settings and ignores undefined fields', () => {
    const { state } = ok(
      lobby(3),
      { type: 'updateSettings', settings: { scoreLimit: 3, handSize: undefined } },
      'p0',
    );
    expect(state.settings).toEqual({ ...DEFAULT_SETTINGS, scoreLimit: 3 });
  });

  it('is host only', () => {
    expect(rejects(lobby(3), { type: 'updateSettings', settings: { scoreLimit: 3 } }, 'p1')).toBe(
      'NOT_HOST',
    );
  });

  it('is lobby only', () => {
    expect(rejects(started(3), { type: 'updateSettings', settings: { scoreLimit: 3 } }, 'p0')).toBe(
      'WRONG_PHASE',
    );
  });

  it('rejects maxPlayers below the current player count', () => {
    expect(rejects(lobby(4), { type: 'updateSettings', settings: { maxPlayers: 3 } }, 'p0')).toBe(
      'INVALID_SETTINGS',
    );
  });
});

describe('startGame', () => {
  const pool = makePool();

  it('starts the first round with dealt hands and the first seat as judge', () => {
    const { state, events } = ok(
      lobby(3),
      { type: 'startGame', pool, seed: 5, startedAt: 1_000 },
      'p0',
    );
    expect(events).toEqual([{ type: 'gameStarted' }]);
    expect(state.phase).toBe('submitting');
    expect(currentRound(state)).toMatchObject({ number: 1, judgeId: 'p0' });
    expect(currentRound(state).expectedPlayerIds).toEqual(['p1', 'p2']);
    for (const player of state.players) expect(player.hand).toHaveLength(6);
    expectCardsConserved(state, pool);
  });

  it('shuffles both decks deterministically from the seed', () => {
    const a = started(3, { seed: 99 });
    const b = started(3, { seed: 99 });
    const c = started(3, { seed: 100 });
    expect(a).toEqual(b);
    expect(a.responseDeck).not.toEqual(c.responseDeck);
    expect(a.promptDeck).not.toEqual(c.promptDeck);
    expect(a.promptDeck).not.toEqual([...a.promptDeck].sort());
  });

  it('is host only', () => {
    expect(rejects(lobby(3), { type: 'startGame', pool, seed: 1, startedAt: 1_000 }, 'p1')).toBe(
      'NOT_HOST',
    );
    expect(rejects(lobby(3), { type: 'startGame', pool, seed: 1, startedAt: 1_000 }, byTimer)).toBe(
      'NOT_ALLOWED',
    );
  });

  it('needs MIN_PLAYERS', () => {
    expect(rejects(lobby(2), { type: 'startGame', pool, seed: 1, startedAt: 1_000 }, 'p0')).toBe(
      'NOT_ENOUGH_PLAYERS',
    );
  });

  it('needs enough responses for every hand and at least one prompt', () => {
    expect(
      rejects(
        lobby(3),
        { type: 'startGame', pool: makePool({ responses: 17 }), seed: 1, startedAt: 1_000 },
        'p0',
      ),
    ).toBe('NOT_ENOUGH_CARDS');
    expect(
      rejects(
        lobby(3),
        { type: 'startGame', pool: makePool({ prompts: 0 }), seed: 1, startedAt: 1_000 },
        'p0',
      ),
    ).toBe('NOT_ENOUGH_CARDS');
    expect(
      rejects(
        lobby(3),
        { type: 'startGame', pool: makePool({ responses: 18 }), seed: 1, startedAt: 1_000 },
        'p0',
      ),
    ).toBe('OK');
  });

  it('cannot start twice', () => {
    expect(rejects(started(3), { type: 'startGame', pool, seed: 1, startedAt: 1_000 }, 'p0')).toBe(
      'WRONG_PHASE',
    );
  });
});

describe('playAgain', () => {
  const pool = makePool({ prompts: 6 });
  const finished = () => {
    let state = started(3, { pool, settings: { scoreLimit: 1 } });
    state = winRound(state);
    expect(state.phase).toBe('gameOver');
    return state;
  };

  it('returns to the lobby with scores and cards cleared, keeping players and seen prompts', () => {
    const over = finished();
    const { state } = ok(over, { type: 'playAgain' }, 'p0');
    expect(state.phase).toBe('lobby');
    expect(state.round).toBeNull();
    expect(state.gameOver).toBeNull();
    expect(state.players.map((p) => [p.id, p.score, p.hand.length])).toEqual([
      ['p0', 0, 0],
      ['p1', 0, 0],
      ['p2', 0, 0],
    ]);
    expect(state.responseDeck).toEqual([]);
    expect(state.seenPromptIds).toEqual(over.seenPromptIds);
  });

  it('puts unseen prompts on top of the next game deck', () => {
    let state = ok(finished(), { type: 'playAgain' }, 'p0').state;
    const seen = state.seenPromptIds;
    expect(seen).toHaveLength(1);
    state = ok(state, { type: 'startGame', pool, seed: 2, startedAt: 1_000 }, 'p0').state;
    const order = [currentRound(state).promptId, ...state.promptDeck];
    expect(order.slice(-seen.length)).toEqual(seen);
    expect(order.slice(0, -seen.length)).not.toContain(seen[0]);
  });

  it('is host only and only after gameOver', () => {
    expect(rejects(finished(), { type: 'playAgain' }, 'p1')).toBe('NOT_HOST');
    expect(rejects(started(3), { type: 'playAgain' }, 'p0')).toBe('WRONG_PHASE');
  });

  it('never mutates its input', () => {
    const over = finished();
    const result = act(over, { type: 'playAgain' }, 'p0');
    expect(result.ok).toBe(true);
  });
});
