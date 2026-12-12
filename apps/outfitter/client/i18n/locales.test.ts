import { describe, expect, it } from 'vitest';

import de from './locales/de.json';
import en from './locales/en.json';

function leaves(value: unknown, prefix = ''): Record<string, string> {
  if (value !== null && typeof value === 'object' && !Array.isArray(value)) {
    return Object.entries(value).reduce<Record<string, string>>(
      (acc, [key, child]) => Object.assign(acc, leaves(child, prefix ? `${prefix}.${key}` : key)),
      {},
    );
  }
  return { [prefix]: String(value) };
}

function placeholders(text: string): string[] {
  return [...text.matchAll(/\{\{\s*(\w+)\s*\}\}/g)].map((match) => match[1] ?? '').sort();
}

describe('locale keys', () => {
  const english = leaves(en);
  const german = leaves(de);

  it('has the same keys in english and german', () => {
    expect(Object.keys(german).sort()).toEqual(Object.keys(english).sort());
  });

  it('has no empty translations', () => {
    const empty = [...Object.entries(english), ...Object.entries(german)]
      .filter(([, text]) => text.trim() === '')
      .map(([key]) => key);
    expect(empty).toEqual([]);
  });

  it('uses the same interpolation placeholders in both languages', () => {
    const mismatched = Object.entries(english)
      .filter(([key, text]) => placeholders(german[key] ?? '').join() !== placeholders(text).join())
      .map(([key]) => key);
    expect(mismatched).toEqual([]);
  });
});
