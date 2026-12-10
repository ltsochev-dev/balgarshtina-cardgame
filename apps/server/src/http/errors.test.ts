import { describe, expect, it } from 'vitest';
import { errorBody, httpStatusFor } from './errors';

describe('httpStatusFor', () => {
  it('maps transport codes to their HTTP status', () => {
    expect(httpStatusFor('ROOM_NOT_FOUND')).toBe(404);
    expect(httpStatusFor('BAD_REQUEST')).toBe(400);
    expect(httpStatusFor('RATE_LIMITED')).toBe(429);
  });

  it('maps game codes to 409', () => {
    expect(httpStatusFor('ROOM_FULL')).toBe(409);
    expect(httpStatusFor('NICKNAME_TAKEN')).toBe(409);
  });
});

describe('errorBody', () => {
  it('leaves out a missing message and truncates a long one', () => {
    expect(errorBody('ROOM_FULL')).toEqual({ code: 'ROOM_FULL' });
    expect(errorBody('BAD_REQUEST', 'x'.repeat(600)).message).toHaveLength(500);
  });
});
