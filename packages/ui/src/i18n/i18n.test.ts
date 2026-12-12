import { afterEach, describe, expect, it } from 'vitest';

import { ApiError } from '../api/apiFetch';
import { getLocale, i18n, initAppI18n, setLocale } from './instance';
import {
  LOCALE_STORAGE_KEY,
  detectLocale,
  isLocale,
  normalizeLocale,
  readStoredLocale,
  type LocaleStorage,
} from './locale';
import de from './locales/de.json';
import en from './locales/en.json';
import { translateApiError } from './translateApiError';

function memoryStorage(initial: Record<string, string> = {}): LocaleStorage & {
  data: Record<string, string>;
} {
  const data = { ...initial };
  return {
    data,
    getItem: (key) => data[key] ?? null,
    setItem: (key, value) => {
      data[key] = value;
    },
    removeItem: (key) => {
      delete data[key];
    },
  };
}

function leaves(value: unknown, prefix = ''): string[] {
  if (value !== null && typeof value === 'object' && !Array.isArray(value)) {
    const entries = Object.entries(value);
    if (entries.length === 0) return [];
    return entries.flatMap(([key, child]) => leaves(child, prefix ? prefix + '.' + key : key));
  }
  return [prefix];
}

afterEach(async () => {
  await setLocale('en');
});

describe('locale detection', () => {
  it('normalizes browser tags to supported locales', () => {
    expect(normalizeLocale('de-DE')).toBe('de');
    expect(normalizeLocale('DE')).toBe('de');
    expect(normalizeLocale('en_GB')).toBe('en');
    expect(normalizeLocale('fr-FR')).toBe('en');
    expect(normalizeLocale(undefined)).toBe('en');
    expect(isLocale('de')).toBe(true);
    expect(isLocale('fr')).toBe(false);
  });

  it('prefers the saved locale, then the browser language, then English', () => {
    expect(detectLocale({ storage: memoryStorage({ [LOCALE_STORAGE_KEY]: 'de' }), navigatorLanguage: 'en-US' })).toBe(
      'de',
    );
    expect(detectLocale({ storage: memoryStorage(), navigatorLanguage: 'de-AT' })).toBe('de');
    expect(detectLocale({ storage: memoryStorage(), navigatorLanguage: 'ja-JP' })).toBe('en');
    expect(detectLocale({ storage: null, navigatorLanguage: null })).toBe('en');
  });

  it('ignores invalid saved values', () => {
    expect(detectLocale({ storage: memoryStorage({ [LOCALE_STORAGE_KEY]: 'xx' }), navigatorLanguage: 'en' })).toBe(
      'en',
    );
  });

  it('migrates the legacy Budget Planner key to the shared key', () => {
    const storage = memoryStorage({ 'budgetplanner.locale': 'de' });
    expect(readStoredLocale({ storage })).toBe('de');
    expect(storage.data).toEqual({ [LOCALE_STORAGE_KEY]: 'de' });
  });
});

describe('shared ui translations', () => {
  it('has the same keys in English and German', () => {
    const enKeys = leaves(en).map((key) => key.replace(/_(one|other)$/, ''));
    const deKeys = leaves(de)
      .filter((key) => !key.startsWith('adminLog.runKind.'))
      .map((key) => key.replace(/_(one|other)$/, ''));
    expect([...new Set(deKeys)].sort()).toEqual([...new Set(enKeys)].sort());
  });

  it('translates ui strings and follows language changes', async () => {
    expect(i18n.t('ui:common.cancel')).toBe('Cancel');
    await setLocale('de');
    expect(getLocale()).toBe('de');
    expect(i18n.t('ui:common.cancel')).toBe('Abbrechen');
  });

  it('falls back to English for app strings without a German translation', async () => {
    initAppI18n({
      resources: { en: { greeting: 'Hello', farewell: 'Bye' }, de: { greeting: 'Hallo' } },
      locale: 'de',
    });
    expect(getLocale()).toBe('de');
    expect(i18n.t('greeting')).toBe('Hallo');
    expect(i18n.t('farewell')).toBe('Bye');
    expect(i18n.t('ui:layout.signOut')).toBe('Abmelden');
  });
});

describe('translateApiError', () => {
  it('uses a translation for the error code, then the message, then a generic error', async () => {
    initAppI18n({
      resources: {
        en: { errors: { forbidden: 'Not allowed.' } },
        de: { errors: { forbidden: 'Nicht erlaubt.' } },
      },
    });
    await setLocale('de');
    expect(translateApiError(new ApiError('Forbidden', 403, [], 'forbidden'))).toBe('Nicht erlaubt.');
    expect(translateApiError(new ApiError('Server exploded', 500, [], 'unknown_code'))).toBe('Server exploded');
    expect(translateApiError(new ApiError('', 500))).toBe('Etwas ist schiefgelaufen. Versuch es erneut.');
    expect(translateApiError('weird')).toBe('Etwas ist schiefgelaufen. Versuch es erneut.');
  });

  it('can ignore server messages and use a fallback key instead', () => {
    expect(
      translateApiError(new ApiError('Raw text', 500), undefined, {
        fallbackKey: 'ui:adminLog.loadFailed',
        useMessage: false,
      }),
    ).toBe('Could not load logs');
  });

  it('reports network failures as offline', () => {
    expect(translateApiError(new TypeError('Failed to fetch'))).toBe(
      "You're offline. Check your connection and try again.",
    );
  });
});
