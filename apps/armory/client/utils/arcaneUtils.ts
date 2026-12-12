import type { Arcane } from '../components/ModBuilder/ArcaneSlots';
import { sanitizeDisplayTextKeepDamageTokens } from './damageTypeTokens';
import { pickLocalizedJson, type DisplayLocale } from './localizedText';

export function getMaxRank(arcane: Arcane): number {
  try {
    if (arcane.level_stats) {
      const stats = JSON.parse(arcane.level_stats);
      return Array.isArray(stats) && stats.length > 0 ? stats.length - 1 : 5;
    }
  } catch {}
  return 5;
}

/** Display text for an arcane rank; German level_stats_de when available (display only). */
export function getArcaneDescription(
  arcane: Arcane,
  rank?: number,
  locale: DisplayLocale = 'en',
): string {
  try {
    const levelStats = pickLocalizedJson(arcane.level_stats, arcane.level_stats_de, locale);
    if (levelStats) {
      const stats = JSON.parse(levelStats);
      if (Array.isArray(stats) && stats.length > 0) {
        const idx = rank != null ? Math.min(rank, stats.length - 1) : stats.length - 1;
        const entry = stats[idx];
        if (typeof entry === 'object' && entry.stats) {
          return sanitizeDisplayTextKeepDamageTokens((entry.stats as string[]).join(' '));
        }
        if (typeof entry === 'string') return sanitizeDisplayTextKeepDamageTokens(entry);
      }
    }
  } catch {}
  return '';
}
