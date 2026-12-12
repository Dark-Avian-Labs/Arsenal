import { describe, expect, it } from 'vitest';

import de from './locales/de.json';
import en from './locales/en.json';

function leaves(value: unknown, prefix = ''): string[] {
  if (value !== null && typeof value === 'object' && !Array.isArray(value)) {
    return Object.entries(value).flatMap(([key, child]) => leaves(child, prefix ? `${prefix}.${key}` : key));
  }
  return [prefix];
}

describe('sentinel locale keys', () => {
  it('has the same keys in english and german', () => {
    const enKeys = new Set(leaves(en));
    const deKeys = new Set(leaves(de));
    expect([...enKeys].filter((key) => !deKeys.has(key))).toEqual([]);
    expect([...deKeys].filter((key) => !enKeys.has(key))).toEqual([]);
  });

  it('has no empty strings', () => {
    for (const bundle of [en, de]) {
      const flat = JSON.stringify(bundle);
      expect(flat).not.toContain('""');
    }
  });
});
