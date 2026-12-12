import { deDE } from '@clerk/localizations';
import { describe, expect, it } from 'vitest';

import { SUPPORTED_LOCALES } from '../i18n/locale';
import { loadClerkLocalization } from './clerkLocalization';

describe('loadClerkLocalization', () => {
  it("leaves English on Clerk's built-in default", async () => {
    expect(await loadClerkLocalization('en')).toBeUndefined();
  });

  it('loads the German Clerk strings for de', async () => {
    expect(await loadClerkLocalization('de')).toBe(deDE);
  });

  it('answers for every supported locale', async () => {
    for (const locale of SUPPORTED_LOCALES) {
      await expect(loadClerkLocalization(locale)).resolves.not.toThrow();
    }
  });
});
