import i18n from 'i18next';

import en from './locales/en.json';

type Vars = Record<string, string | number>;

function lookupEnglish(key: string): string | undefined {
  let node: unknown = en;
  for (const part of key.split('.')) {
    if (node === null || typeof node !== 'object') return undefined;
    node = (node as Record<string, unknown>)[part];
  }
  return typeof node === 'string' ? node : undefined;
}

function interpolate(text: string, vars?: Vars): string {
  if (!vars) return text;
  return text.replace(/\{\{(\w+)\}\}/g, (match, name: string) =>
    name in vars ? String(vars[name]) : match,
  );
}

/**
 * Translate outside React (utils, module constants). Falls back to the English string when
 * i18next has not been initialised (unit tests) so callers always get readable text.
 */
export function tr(key: string, vars?: Vars): string {
  if (i18n.isInitialized && i18n.exists(key))
    return i18n.t(key, (vars ?? {}) as Record<string, unknown>) as string;
  return interpolate(lookupEnglish(key) ?? key, vars);
}
