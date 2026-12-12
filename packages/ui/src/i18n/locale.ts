import { readSharedCookie, writeSharedCookie } from '../lib/sharedCookie';

export const SUPPORTED_LOCALES = ['en', 'de'] as const;
export type Locale = (typeof SUPPORTED_LOCALES)[number];

export const DEFAULT_LOCALE: Locale = 'en';
/** Shared localStorage key for the chosen display language across all Dark Avian Labs apps. */
export const LOCALE_STORAGE_KEY = 'dal.locale';
/** Older per-app keys that are migrated to {@link LOCALE_STORAGE_KEY} on first read. */
export const LEGACY_LOCALE_STORAGE_KEYS: readonly string[] = ['budgetplanner.locale'];
/**
 * Cross-subdomain cookie holding the chosen display language. Same name and attributes as the
 * shared theme cookies (\`dal.theme.mode\`, \`dal.ui.style\`); it wins over localStorage on read.
 */
export const LOCALE_COOKIE = 'dal.locale';

/** Language names in their own language, so they stay readable whatever is selected. */
export const LOCALE_LABELS: Record<Locale, string> = {
  en: 'English',
  de: 'Deutsch',
};

export interface LocaleStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface LocaleStorageOptions {
  storage?: LocaleStorage | null;
  storageKey?: string;
  legacyKeys?: readonly string[];
  /** Raw cookie header override (tests). \`undefined\` reads \`document.cookie\`; \`null\` skips cookies. */
  cookie?: string | null;
  /** Cookie writer override (tests). \`undefined\` writes \`document.cookie\`; \`null\` skips cookies. */
  writeCookie?: ((name: string, value: string) => void) | null;
}

export function isLocale(value: unknown): value is Locale {
  return typeof value === 'string' && (SUPPORTED_LOCALES as readonly string[]).includes(value);
}

/** Maps "de-DE", "DE" or "de" to "de"; anything unsupported becomes the English default. */
export function normalizeLocale(value: string | null | undefined): Locale {
  const base = (value ?? '').trim().toLowerCase().split(/[-_]/)[0];
  return isLocale(base) ? base : DEFAULT_LOCALE;
}

function browserStorage(): LocaleStorage | null {
  try {
    return typeof window === 'undefined' ? null : window.localStorage;
  } catch {
    return null;
  }
}

function resolveStorage(options: LocaleStorageOptions): LocaleStorage | null {
  return options.storage === undefined ? browserStorage() : options.storage;
}

/** Reads the shared locale cookie; null when missing, invalid, or outside a browser. */
export function readLocaleCookie(options: LocaleStorageOptions = {}): Locale | null {
  const raw = readSharedCookie(LOCALE_COOKIE, options.cookie)?.trim();
  return isLocale(raw) ? raw : null;
}

function writeLocaleCookie(locale: Locale, options: LocaleStorageOptions): void {
  if (options.writeCookie === null) return;
  if (options.writeCookie) {
    options.writeCookie(LOCALE_COOKIE, locale);
    return;
  }
  writeSharedCookie(LOCALE_COOKIE, locale);
}

export function readStoredLocale(options: LocaleStorageOptions = {}): Locale | null {
  const storage = resolveStorage(options);
  if (!storage) return null;
  const key = options.storageKey ?? LOCALE_STORAGE_KEY;
  try {
    const current = storage.getItem(key);
    if (isLocale(current)) return current;
    for (const legacyKey of options.legacyKeys ?? LEGACY_LOCALE_STORAGE_KEYS) {
      if (legacyKey === key) continue;
      const legacy = storage.getItem(legacyKey);
      if (!isLocale(legacy)) continue;
      storage.setItem(key, legacy);
      storage.removeItem(legacyKey);
      return legacy;
    }
  } catch {
    return null;
  }
  return null;
}

function writeStoredLocale(locale: Locale, options: LocaleStorageOptions = {}): void {
  const storage = resolveStorage(options);
  if (!storage) return;
  try {
    storage.setItem(options.storageKey ?? LOCALE_STORAGE_KEY, locale);
  } catch {
    // Private mode or blocked storage: the choice still applies for this page load.
  }
}

/**
 * Remembers the chosen language in the cross-subdomain cookie and in localStorage (\`dal.locale\`),
 * mirroring how the theme mode and UI style are persisted.
 */
export function persistLocale(locale: Locale, options: LocaleStorageOptions = {}): void {
  writeLocaleCookie(locale, options);
  writeStoredLocale(locale, options);
}

function browserLanguage(): string | undefined {
  return typeof navigator === 'undefined' ? undefined : navigator.language;
}

/** Shared cookie first, then the saved localStorage choice, then the browser language, then English. */
export function detectLocale(
  options: LocaleStorageOptions & { navigatorLanguage?: string | null } = {},
): Locale {
  const fromCookie = readLocaleCookie(options);
  if (fromCookie) return fromCookie;
  const stored = readStoredLocale(options);
  if (stored) return stored;
  const nav =
    options.navigatorLanguage === undefined ? browserLanguage() : options.navigatorLanguage;
  return normalizeLocale(nav);
}
