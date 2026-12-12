import { describe, expect, it } from 'vitest';

import { localizedName, matchesLocalizedName, pickLocalizedJson, pickLocalizedText } from './localizedText';

describe('pickLocalizedText', () => {
  it('returns English for the English locale', () => {
    expect(pickLocalizedText('Serration', 'Zackenklinge', 'en')).toBe('Serration');
  });
  it('returns German when the locale is German and a translation exists', () => {
    expect(pickLocalizedText('Serration', 'Zackenklinge', 'de')).toBe('Zackenklinge');
  });
  it('falls back to English when the German value is null, undefined or blank', () => {
    expect(pickLocalizedText('Serration', null, 'de')).toBe('Serration');
    expect(pickLocalizedText('Serration', undefined, 'de')).toBe('Serration');
    expect(pickLocalizedText('Serration', '  ', 'de')).toBe('Serration');
  });
});

describe('pickLocalizedJson', () => {
  it('returns the German JSON for German', () => {
    expect(pickLocalizedJson('["+15% Damage"]', '["+15% Schaden"]', 'de')).toBe('["+15% Schaden"]');
  });
  it('falls back to English for English, null and invalid JSON', () => {
    expect(pickLocalizedJson('["a"]', '["b"]', 'en')).toBe('["a"]');
    expect(pickLocalizedJson('["a"]', null, 'de')).toBe('["a"]');
    expect(pickLocalizedJson('["a"]', '', 'de')).toBe('["a"]');
    expect(pickLocalizedJson('["a"]', 'not json', 'de')).toBe('["a"]');
  });
});

describe('localized names', () => {
  it('picks the display name and matches either language', () => {
    const item = { name: 'Point Strike', name_de: 'Punktschlag' };
    expect(localizedName(item, 'de')).toBe('Punktschlag');
    expect(localizedName({ name: 'Point Strike', name_de: null }, 'de')).toBe('Point Strike');
    expect(matchesLocalizedName(item, 'point')).toBe(true);
    expect(matchesLocalizedName(item, 'PUNKT')).toBe(true);
    expect(matchesLocalizedName(item, 'serration')).toBe(false);
  });
});
