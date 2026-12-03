import { describe, expect, it } from 'vitest';

import de from './locales/de.json';
import en from './locales/en.json';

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
});
