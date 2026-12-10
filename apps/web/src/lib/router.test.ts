import { describe, expect, it } from 'vitest';
import { matchRoute } from './router';

describe('matchRoute', () => {
  it.each([
    ['/', { name: 'home' }],
    ['/new', { name: 'create' }],
    ['/new/', { name: 'create' }],
    ['/KQZP', { name: 'room', code: 'KQZP' }],
    ['/kqzp', { name: 'room', code: 'KQZP' }],
    ['/KQZ', { name: 'notFound' }],
    ['/KQZP/x', { name: 'notFound' }],
  ])('%s', (path, route) => {
    expect(matchRoute(path)).toEqual(route);
  });
});
