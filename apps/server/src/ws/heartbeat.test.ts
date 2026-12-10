import { EventEmitter } from 'node:events';
import { describe, expect, it } from 'vitest';
import { Heartbeat } from './heartbeat';

class FakePingSocket extends EventEmitter {
  pings = 0;
  terminated = false;
  ping(): void {
    this.pings++;
  }
  terminate(): void {
    this.terminated = true;
    this.emit('close');
  }
}

describe('Heartbeat', () => {
  it('pings every tracked socket on each tick', () => {
    const heartbeat = new Heartbeat();
    const socket = new FakePingSocket();
    heartbeat.track(socket);
    heartbeat.tick();
    socket.emit('pong');
    heartbeat.tick();
    expect(socket.pings).toBe(2);
    expect(socket.terminated).toBe(false);
  });

  it('terminates a socket that did not answer the previous ping', () => {
    const heartbeat = new Heartbeat();
    const socket = new FakePingSocket();
    heartbeat.track(socket);
    heartbeat.tick();
    heartbeat.tick();
    expect(socket.terminated).toBe(true);
    expect(heartbeat.trackedCount).toBe(0);
  });

  it('forgets a socket once it closes', () => {
    const heartbeat = new Heartbeat();
    const socket = new FakePingSocket();
    heartbeat.track(socket);
    socket.emit('close');
    heartbeat.tick();
    expect(socket.pings).toBe(0);
    expect(heartbeat.trackedCount).toBe(0);
  });
});
