import { ClerkProvider } from '@clerk/react';
import { useEffect, useState, type ComponentProps } from 'react';

import { useLocale } from '../i18n/instance';
import type { Locale } from '../i18n/locale';

export type ClerkProviderProps = ComponentProps<typeof ClerkProvider>;
export type ClerkLocalization = NonNullable<ClerkProviderProps['localization']>;

/**
 * Clerk's own strings (Sign in, Sign up, the Profile modal) per display language. English is
 * Clerk's built-in default and the fallback, so it needs no resource. Each other language is
 * loaded on demand so it never lands in the bundle of users who stay on English.
 */
const CLERK_LOCALIZATION_LOADERS: Record<Locale, (() => Promise<ClerkLocalization>) | undefined> = {
  en: undefined,
  de: async () => (await import('@clerk/localizations/de-DE')).deDE,
};

/** The Clerk localization for a display language, or undefined for English (Clerk's default). */
export async function loadClerkLocalization(
  locale: Locale,
): Promise<ClerkLocalization | undefined> {
  return CLERK_LOCALIZATION_LOADERS[locale]?.();
}

/**
 * Clerk localization for the current display language; re-renders when the language changes.
 * Stays undefined (English) until a non-English bundle has loaded.
 */
export function useClerkLocalization(): ClerkLocalization | undefined {
  const locale = useLocale();
  const [loaded, setLoaded] = useState<{
    locale: Locale;
    localization: ClerkLocalization | undefined;
  } | null>(null);

  useEffect(() => {
    let cancelled = false;
    void loadClerkLocalization(locale)
      .then((localization) => {
        if (!cancelled) setLoaded({ locale, localization });
      })
      .catch(() => {
        // Keep Clerk in English if the language bundle fails to load.
        if (!cancelled) setLoaded({ locale, localization: undefined });
      });
    return () => {
      cancelled = true;
    };
  }, [locale]);

  return loaded?.locale === locale ? loaded.localization : undefined;
}

/**
 * ClerkProvider that follows the app's display language (switched live by <LocaleSwitcher />),
 * so Sign in, Sign up and the Profile modal match the rest of the UI.
 */
export function LocalizedClerkProvider({ localization, ...props }: ClerkProviderProps) {
  const clerkLocalization = useClerkLocalization();
  return <ClerkProvider {...props} localization={localization ?? clerkLocalization} />;
}
