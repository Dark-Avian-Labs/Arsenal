import { afterEach, describe, expect, it, vi } from 'vitest';

import { readSharedCookie, writeSharedCookie } from '../lib/sharedCookie';
import {
  LOCALE_COOKIE,
  LOCALE_STORAGE_KEY,
  detectLocale,
  persistLocale,
  readLocaleCookie,
  type LocaleStorage,
} from './locale';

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

/** Minimal document/window so the real shared cookie writer can run in the node test environment. */
function stubBrowser(protocol: 'http:' | 'https:', hostname = 'codex.darkavianlabs.com') {
  const writes: string[] = [];
  let cookie = '';
  vi.stubGlobal('document', {
    get cookie() {
      return cookie;
    },
    set cookie(value: string) {
      writes.push(value);
      cookie = value.split(';')[0] ?? '';
    },
  });
  vi.stubGlobal('window', { location: { protocol, hostname } });
  return writes;
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe('locale cookie', () => {
  it('uses the same cookie name as the localStorage key', () => {
    expect(LOCALE_COOKIE).toBe('dal.locale');
    expect(LOCALE_COOKIE).toBe(LOCALE_STORAGE_KEY);
  });

  it('reads the shared cookie and ignores missing or invalid values', () => {
    expect(readLocaleCookie({ cookie: 'dal.theme.mode=dark; dal.locale=de; dal.ui.style=ink' })).toBe('de');
    expect(readLocaleCookie({ cookie: 'dal.locale=en' })).toBe('en');
    expect(readLocaleCookie({ cookie: 'dal.locale=fr' })).toBeNull();
    expect(readLocaleCookie({ cookie: 'dal.locale=' })).toBeNull();
    expect(readLocaleCookie({ cookie: '' })).toBeNull();
    expect(readLocaleCookie({ cookie: null })).toBeNull();
    // Outside a browser (no document) there is no cookie.
    expect(readLocaleCookie()).toBeNull();
  });

  it('does not confuse cookies whose names merely end with the locale cookie name', () => {
    expect(readSharedCookie('dal.locale', 'xdal.locale=de')).toBeNull();
    expect(readSharedCookie('dal.locale', 'xdal.locale=de; dal.locale=en')).toBe('en');
  });

  it('prefers the cookie over localStorage, then falls back to localStorage, browser language and English', () => {
    expect(
      detectLocale({
        cookie: 'dal.locale=de',
        storage: memoryStorage({ [LOCALE_STORAGE_KEY]: 'en' }),
        navigatorLanguage: 'en-US',
      }),
    ).toBe('de');
    expect(
      detectLocale({
        cookie: 'dal.locale=en',
        storage: memoryStorage({ [LOCALE_STORAGE_KEY]: 'de' }),
        navigatorLanguage: 'de-DE',
      }),
    ).toBe('en');
    // Invalid cookie falls through to localStorage.
    expect(
      detectLocale({
        cookie: 'dal.locale=xx',
        storage: memoryStorage({ [LOCALE_STORAGE_KEY]: 'de' }),
        navigatorLanguage: 'en-US',
      }),
    ).toBe('de');
    expect(
      detectLocale({
        cookie: '',
        storage: memoryStorage({ 'budgetplanner.locale': 'de' }),
        navigatorLanguage: 'en-US',
      }),
    ).toBe('de');
    expect(detectLocale({ cookie: '', storage: memoryStorage(), navigatorLanguage: 'de-AT' })).toBe('de');
    expect(detectLocale({ cookie: '', storage: memoryStorage(), navigatorLanguage: 'ja-JP' })).toBe('en');
    expect(detectLocale({ cookie: null, storage: null, navigatorLanguage: null })).toBe('en');
  });

  it('persists the choice to both the cookie and localStorage', () => {
    const storage = memoryStorage();
    const writes: Array<[string, string]> = [];
    persistLocale('de', { storage, writeCookie: (name, value) => writes.push([name, value]) });
    expect(writes).toEqual([['dal.locale', 'de']]);
    expect(storage.data).toEqual({ [LOCALE_STORAGE_KEY]: 'de' });
  });

  it('writes the cookie with the same attributes as the shared theme cookies', () => {
    const writes = stubBrowser('https:');
    vi.stubEnv('VITE_SHARED_THEME_COOKIE_DOMAIN', '');
    writeSharedCookie('dal.theme.mode', 'dark');
    persistLocale('de', { storage: memoryStorage() });
    expect(writes).toHaveLength(2);
    expect(writes[1]).toBe('dal.locale=de; Max-Age=31536000; Path=/; SameSite=Lax; Secure');
    expect(writes[1]?.replace('dal.locale=de', '')).toBe(writes[0]?.replace('dal.theme.mode=dark', ''));
  });

  it('omits Secure on plain HTTP like the theme cookies', () => {
    const writes = stubBrowser('http:');
    persistLocale('en', { storage: memoryStorage() });
    expect(writes).toEqual(['dal.locale=en; Max-Age=31536000; Path=/; SameSite=Lax']);
  });

  it('scopes the cookie to the shared domain when one is configured (production: .darkavianlabs.com)', () => {
    const writes = stubBrowser('https:');
    vi.stubEnv('VITE_SHARED_THEME_COOKIE_DOMAIN', '.darkavianlabs.com');
    persistLocale('de', { storage: memoryStorage() });
    expect(writes).toEqual([
      'dal.locale=de; Max-Age=31536000; Path=/; SameSite=Lax; Secure; Domain=.darkavianlabs.com',
    ]);
  });

  it('keeps the cookie host-only when the page is outside the shared domain', () => {
    const writes = stubBrowser('http:', 'codex.localhost');
    vi.stubEnv('VITE_SHARED_THEME_COOKIE_DOMAIN', '.preview.example');
    writeSharedCookie('dal.theme.mode', 'dark');
    expect(writes).toEqual(['dal.theme.mode=dark; Max-Age=31536000; Path=/; SameSite=Lax']);
  });
});
