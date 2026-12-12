import type { WarframeRow } from '../../../shared/warframeTypes.js';

/** Canonical (English) item name. Used for matching, keys and game logic; never translated. */
export function warframeItemName(row: WarframeRow): string {
  return row.name || row.item_name || '';
}

/**
 * Name shown to the user. Display-only: the German catalog name is used when the UI language is
 * German and a German name exists, otherwise the English name.
 */
export function warframeDisplayName(row: WarframeRow, locale: string): string {
  if (locale === 'de') {
    const german = row.name_de?.trim();
    if (german) return german;
  }
  return warframeItemName(row);
}

/**
 * Client-side worksheet search. Matches the English name and the German name (when present),
 * case-insensitively, whatever the UI language is. An empty query matches every row.
 */
export function warframeRowMatchesSearch(row: WarframeRow, query: string): boolean {
  const needle = query.trim().toLowerCase();
  if (needle.length === 0) return true;
  const candidates = [row.name, row.item_name, row.name_de];
  return candidates.some(
    (candidate) => typeof candidate === 'string' && candidate.toLowerCase().includes(needle),
  );
}
