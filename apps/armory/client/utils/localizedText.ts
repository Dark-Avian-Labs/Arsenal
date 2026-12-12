/**
 * Display-only helpers for the German catalog layer. Core logic (parsers, filters, math,
 * build storage) must keep reading the English fields; only rendering goes through these.
 */
export type DisplayLocale = 'en' | 'de' | (string & {});

function hasText(value: string | null | undefined): value is string {
  return typeof value === 'string' && value.trim() !== '';
}

/** German text when the locale is German and a translation exists, English otherwise. */
export function pickLocalizedText(
  en: string,
  de: string | null | undefined,
  locale: DisplayLocale,
): string;
export function pickLocalizedText(
  en: string | null | undefined,
  de: string | null | undefined,
  locale: DisplayLocale,
): string | undefined;
export function pickLocalizedText(
  en: string | null | undefined,
  de: string | null | undefined,
  locale: DisplayLocale,
): string | undefined {
  if (locale === 'de' && hasText(de)) return de;
  return en ?? undefined;
}

/**
 * Same as pickLocalizedText for JSON-encoded catalog fields (per-rank descriptions, level_stats,
 * set_stats). Falls back to English when the German value is missing or not valid JSON.
 */
export function pickLocalizedJson(
  en: string | null | undefined,
  de: string | null | undefined,
  locale: DisplayLocale,
): string | undefined {
  if (locale === 'de' && hasText(de)) {
    try {
      JSON.parse(de);
      return de;
    } catch {
      return en ?? undefined;
    }
  }
  return en ?? undefined;
}

export interface LocalizedNamed {
  name: string;
  name_de?: string | null;
}

/** Display name for a catalog item. */
export function localizedName(item: LocalizedNamed, locale: DisplayLocale): string {
  return pickLocalizedText(item.name, item.name_de, locale);
}

/** Case-insensitive name match against both the English and the German name. */
export function matchesLocalizedName(item: LocalizedNamed, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  if (item.name.toLowerCase().includes(q)) return true;
  return hasText(item.name_de) && item.name_de.toLowerCase().includes(q);
}
