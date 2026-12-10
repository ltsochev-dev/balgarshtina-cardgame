import { describe, expect, it } from 'vitest';
import { prepareCardFields } from './card-fields';

describe('prepareCardFields', () => {
  it('derives pick from the blanks and normalizes the text', () => {
    expect(
      prepareCardFields({ type: 'prompt', text: '  ___ и _____  влизат в бар ', draw: '1' }),
    ).toEqual({
      ok: true,
      fields: { type: 'prompt', text: '___ и ___ влизат в бар', pick: 2, draw: 1 },
    });
  });

  it('gives a response no pick and no draw', () => {
    expect(prepareCardFields({ type: 'response', text: 'Баба ми на дискотека', draw: '' })).toEqual(
      {
        ok: true,
        fields: { type: 'response', text: 'Баба ми на дискотека', pick: null, draw: 0 },
      },
    );
  });

  it('refuses a prompt without blanks or with too many', () => {
    expect(prepareCardFields({ type: 'prompt', text: 'Няма празно място' })).toMatchObject({
      ok: false,
      errors: { text: expect.any(String) },
    });
    expect(prepareCardFields({ type: 'prompt', text: '___ ___ ___ ___' }).ok).toBe(false);
  });

  it('refuses a response with blanks or a draw', () => {
    expect(prepareCardFields({ type: 'response', text: 'Аз и ___' })).toMatchObject({
      ok: false,
      errors: { text: expect.any(String) },
    });
    expect(prepareCardFields({ type: 'response', text: 'Аз', draw: 2 })).toMatchObject({
      ok: false,
      errors: { draw: expect.any(String) },
    });
  });

  it('refuses an unknown type, empty text and a bad draw', () => {
    expect(prepareCardFields({ type: 'joke', text: ' ' })).toEqual({
      ok: false,
      errors: { type: expect.any(String), text: expect.any(String) },
    });
    expect(prepareCardFields({ type: 'prompt', text: '___', draw: '4' })).toMatchObject({
      ok: false,
      errors: { draw: expect.any(String) },
    });
  });
});
