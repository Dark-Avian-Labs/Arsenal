import { describe, expect, it } from 'vitest';

import { timingSafeEqualString } from './timingSafeEqual.ts';

describe('timingSafeEqualString', () => {
  it('matches equal strings and rejects different values and lengths', () => {
    expect(timingSafeEqualString('ingest-token', 'ingest-token')).toBe(true);
    expect(timingSafeEqualString('ingest-token', 'ingest-tokEn')).toBe(false);
    expect(timingSafeEqualString('short', 'much-longer-token')).toBe(false);
    expect(timingSafeEqualString('', 'x')).toBe(false);
    expect(timingSafeEqualString('', '')).toBe(true);
  });
});
