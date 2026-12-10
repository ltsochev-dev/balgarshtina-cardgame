import { describe, expect, it } from 'vitest';
import { FakeSocket, harness } from '../rooms/test-support';
import { liveRoomsHandler } from './live-rooms';

describe('liveRoomsHandler', () => {
  it('lists rooms on GET', async () => {
    const { manager } = harness();
    const { code } = manager.create({ nickname: 'Иван', locale: 'bg' });
    const response = await liveRoomsHandler(manager)({ method: 'get' });
    expect(response.rooms.map((room) => room.code)).toEqual([code]);
    expect(response.notice).toBeUndefined();
  });

  it('closes a room and kicks a player on POST', async () => {
    const { manager } = harness();
    const first = manager.create({ nickname: 'Иван', locale: 'bg' });
    const second = manager.create({ nickname: 'Мария', locale: 'bg' });
    const joined = await manager.join(second.code, 'Петър');
    if (!joined.ok) throw new Error(joined.error);
    const socket = new FakeSocket();
    await manager.get(second.code)?.connect(joined.playerToken, socket);
    const handle = liveRoomsHandler(manager);

    const closed = await handle({
      method: 'post',
      payload: { command: 'close', code: first.code },
    });
    expect(closed.notice?.type).toBe('success');
    expect(closed.rooms.map((room) => room.code)).toEqual([second.code]);

    const kicked = await handle({
      method: 'post',
      payload: { command: 'kick', code: second.code, playerId: joined.playerId },
    });
    expect(kicked.notice?.type).toBe('success');
    expect(kicked.rooms[0]?.players.map((player) => player.nickname)).toEqual(['Мария']);
  });

  it('reports a missing room or a malformed command', async () => {
    const handle = liveRoomsHandler(harness().manager);
    expect(
      (await handle({ method: 'post', payload: { command: 'close', code: 'QQQQ' } })).notice,
    ).toEqual({
      message: expect.any(String),
      type: 'error',
    });
    expect((await handle({ method: 'post', payload: { command: 'explode' } })).notice?.type).toBe(
      'error',
    );
  });
});
