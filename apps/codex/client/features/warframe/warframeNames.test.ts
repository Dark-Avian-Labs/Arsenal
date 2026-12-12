import { describe, expect, it } from 'vitest';

import type { WarframeRow } from '../../../shared/warframeTypes.js';
import { warframeDisplayName, warframeItemName, warframeRowMatchesSearch } from './warframeNames.js';

const row = (overrides: Partial<WarframeRow> = {}): WarframeRow => ({
  id: 1,
  item_name: 'Excalibur Prime',
  name: 'Excalibur Prime',
  name_de: 'Excalibur Prime (DE)',
  ...overrides,
});

describe('warframeDisplayName', () => {
  it('uses the German name when the locale is de and a German name exists', () => {
    expect(warframeDisplayName(row({ name_de: 'Schwert' }), 'de')).toBe('Schwert');
  });

  it('falls back to the English name when name_de is null, empty or blank', () => {
    expect(warframeDisplayName(row({ name_de: null }), 'de')).toBe('Excalibur Prime');
    expect(warframeDisplayName(row({ name_de: '' }), 'de')).toBe('Excalibur Prime');
    expect(warframeDisplayName(row({ name_de: '   ' }), 'de')).toBe('Excalibur Prime');
    expect(warframeDisplayName(row({ name_de: undefined }), 'de')).toBe('Excalibur Prime');
  });

  it('always shows the English name when the locale is en', () => {
    expect(warframeDisplayName(row({ name_de: 'Schwert' }), 'en')).toBe('Excalibur Prime');
  });

  it('falls back to item_name when name is missing', () => {
    expect(warframeDisplayName(row({ name: undefined, name_de: null }), 'de')).toBe('Excalibur Prime');
    expect(warframeDisplayName({ id: 2 }, 'de')).toBe('');
  });

  it('never changes the canonical English item name', () => {
    const german = row({ name_de: 'Schwert' });
    warframeDisplayName(german, 'de');
    expect(warframeItemName(german)).toBe('Excalibur Prime');
    expect(german.item_name).toBe('Excalibur Prime');
  });
});

describe('warframeRowMatchesSearch', () => {
  const german = row({ item_name: 'Soma Prime', name: 'Soma Prime', name_de: 'Soma Prime Gewehr' });

  it('matches every row for an empty or blank query', () => {
    expect(warframeRowMatchesSearch(german, '')).toBe(true);
    expect(warframeRowMatchesSearch(german, '   ')).toBe(true);
  });

  it('matches the English name case-insensitively', () => {
    expect(warframeRowMatchesSearch(german, 'soma')).toBe(true);
    expect(warframeRowMatchesSearch(german, 'SOMA PRIME')).toBe(true);
  });

  it('matches the German name case-insensitively', () => {
    expect(warframeRowMatchesSearch(german, 'gewehr')).toBe(true);
    expect(warframeRowMatchesSearch(german, ' GEWEHR ')).toBe(true);
  });

  it('matches German names regardless of UI language, and rejects unrelated queries', () => {
    expect(warframeRowMatchesSearch(german, 'zzz')).toBe(false);
  });

  it('works for rows without a German name', () => {
    const english = row({ name_de: null });
    expect(warframeRowMatchesSearch(english, 'excalibur')).toBe(true);
    expect(warframeRowMatchesSearch(english, 'schwert')).toBe(false);
  });
});
