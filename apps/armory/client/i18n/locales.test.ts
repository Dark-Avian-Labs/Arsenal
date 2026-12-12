import { describe, expect, it } from 'vitest';

import de from './locales/de.json';
import en from './locales/en.json';
import { tr } from './tr';

function leaves(value: unknown, prefix = ''): string[] {
  if (value !== null && typeof value === 'object' && !Array.isArray(value)) {
    return Object.entries(value).flatMap(([key, child]) => leaves(child, prefix ? `${prefix}.${key}` : key));
  }
  return [prefix];
}

describe('locale keys', () => {
  it('matches english and german', () => {
    expect(leaves(de).sort()).toEqual(leaves(en).sort());
  });

  it('has no empty translations', () => {
    for (const key of leaves(de)) expect(tr(key)).not.toBe('');
  });
});

describe('tr', () => {
  it('falls back to english with interpolation when i18next is not initialised', () => {
    expect(tr('builder.evolution', { tier: 2 })).toBe('Evolution 2');
    expect(tr('missing.key')).toBe('missing.key');
  });
});
