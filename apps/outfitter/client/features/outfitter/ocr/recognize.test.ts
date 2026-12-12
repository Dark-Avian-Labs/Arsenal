import { describe, expect, it } from 'vitest';

import { validateScreenshot } from './recognize';

const png =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

describe('validateScreenshot', () => {
  it('accepts a small PNG data URL', () => {
    expect(validateScreenshot(png)).toEqual({ image: png });
  });

  it('rejects missing, non-image, and >5MB payloads', () => {
    expect(validateScreenshot(null)).toEqual({ error: 'missing' });
    expect(validateScreenshot('not-an-image')).toEqual({ error: 'format' });

    const huge = `data:image/png;base64,${'A'.repeat(7_000_000)}`;
    expect(validateScreenshot(huge)).toEqual({ error: 'tooLarge' });
  });
});
