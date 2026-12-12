import { describe, expect, it } from 'vitest';

import de from './locales/de.json';
import en from './locales/en.json';

function leaves(value: unknown, prefix = ''): Record<string, string> {
  if (value !== null && typeof value === 'object' && !Array.isArray(value)) {
    return Object.assign(
      {},
      ...Object.entries(value).map(([key, child]) => leaves(child, prefix ? `${prefix}.${key}` : key)),
    );
  }
  return { [prefix]: String(value) };
}

function placeholders(text: string): string[] {
  return [...text.matchAll(/\{\{\s*(\w+)\s*\}\}/g)].map((match) => match[1]).sort();
}

const enLeaves = leaves(en);
const deLeaves = leaves(de);

describe('codex locale files', () => {
  it('have the same keys in English and German', () => {
    const enKeys = Object.keys(enLeaves).sort();
    const deKeys = Object.keys(deLeaves).sort();
    expect(deKeys.filter((key) => !(key in enLeaves))).toEqual([]);
    expect(enKeys.filter((key) => !(key in deLeaves))).toEqual([]);
    expect(deKeys).toEqual(enKeys);
  });

  it('have no empty strings', () => {
    const empty = [...Object.entries(enLeaves), ...Object.entries(deLeaves)]
      .filter(([, text]) => text.trim().length === 0)
      .map(([key]) => key);
    expect(empty).toEqual([]);
  });

  it('use the same interpolation placeholders in English and German', () => {
    const mismatched = Object.entries(enLeaves)
      .filter(([key, text]) => placeholders(deLeaves[key] ?? '').join() !== placeholders(text).join())
      .map(([key]) => key);
    expect(mismatched).toEqual([]);
  });
});
