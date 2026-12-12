import i18next, { type i18n as I18nInstance } from 'i18next';
import { initReactI18next, useTranslation } from 'react-i18next';

import {
  LEGACY_LOCALE_STORAGE_KEYS,
  LOCALE_STORAGE_KEY,
  SUPPORTED_LOCALES,
  detectLocale,
  normalizeLocale,
  persistLocale,
  type Locale,
} from './locale';
import de from './locales/de.json';
import en from './locales/en.json';

/** Namespace of the shared chrome strings in packages/ui. */
export const UI_NAMESPACE = 'ui';
/** Default namespace for an app's own strings. */
export const APP_NAMESPACE = 'translation';

/** The one i18next instance shared by packages/ui and the app (react-i18next uses it globally). */
export const i18n: I18nInstance = i18next;

let storageKey = LOCALE_STORAGE_KEY;
let legacyKeys: readonly string[] = LEGACY_LOCALE_STORAGE_KEYS;

function syncDocumentLang(lng: string | undefined): void {
  if (typeof document === 'undefined') return;
  document.documentElement.lang = normalizeLocale(lng);
}

// Initialize a ui-only instance as soon as any shared component loads, so packages/ui works
// (in English or the saved/browser language) even in apps that never call initAppI18n.
if (!i18n.isInitialized) {
  const initial = detectLocale({ storageKey, legacyKeys });
  void i18n.use(initReactI18next).init({
    resources: { en: { [UI_NAMESPACE]: en }, de: { [UI_NAMESPACE]: de } },
    lng: initial,
    fallbackLng: 'en',
    supportedLngs: [...SUPPORTED_LOCALES],
    nonExplicitSupportedLngs: true,
    ns: [UI_NAMESPACE],
    defaultNS: UI_NAMESPACE,
    interpolation: { escapeValue: false },
    initAsync: false,
    react: { useSuspense: false },
  });
  syncDocumentLang(initial);
  i18n.on('languageChanged', syncDocumentLang);
}

type Translations = Record<string, unknown>;

export interface AppI18nOptions {
  /** The app's own strings per locale. English is the source of truth and fallback. */
  resources?: Partial<Record<Locale, Translations>>;
  /** Namespace for the app's resources; becomes the default namespace. Defaults to "translation". */
  defaultNS?: string;
  /** localStorage key for the saved language. Defaults to "dal.locale". */
  storageKey?: string;
  /** Older keys to migrate from. Defaults to ["budgetplanner.locale"]. */
  legacyStorageKeys?: readonly string[];
  /** Force a starting locale instead of detecting it. */
  locale?: Locale;
}

/**
 * Registers the app's translations next to the shared "ui" namespace, picks the starting
 * language (shared cookie, then saved choice, then browser language, then English) and keeps
 * <html lang> in sync.
 * Call once at startup before rendering.
 */
export function initAppI18n(options: AppI18nOptions = {}): I18nInstance {
  const ns = options.defaultNS ?? APP_NAMESPACE;
  storageKey = options.storageKey ?? LOCALE_STORAGE_KEY;
  legacyKeys = options.legacyStorageKeys ?? LEGACY_LOCALE_STORAGE_KEYS;
  for (const locale of SUPPORTED_LOCALES) {
    const bundle = options.resources?.[locale];
    if (bundle) i18n.addResourceBundle(locale, ns, bundle, true, true);
  }
  i18n.setDefaultNamespace(ns);
  const locale = options.locale ?? detectLocale({ storageKey, legacyKeys });
  if (getLocale() !== locale || i18n.language !== locale) void i18n.changeLanguage(locale);
  syncDocumentLang(locale);
  return i18n;
}

export function getLocale(): Locale {
  return normalizeLocale(i18n.resolvedLanguage ?? i18n.language);
}

/** Switches the display language and remembers it in the shared locale cookie and localStorage. */
export async function setLocale(locale: Locale): Promise<void> {
  persistLocale(locale, { storageKey });
  syncDocumentLang(locale);
  if (i18n.language !== locale) await i18n.changeLanguage(locale);
}

/** Current display language; re-renders when it changes. */
export function useLocale(): Locale {
  const { i18n: instance } = useTranslation(UI_NAMESPACE);
  return normalizeLocale(instance.resolvedLanguage ?? instance.language);
}

/** Translation hook bound to the shared "ui" namespace (used inside packages/ui). */
export function useUiTranslation() {
  return useTranslation(UI_NAMESPACE);
}
