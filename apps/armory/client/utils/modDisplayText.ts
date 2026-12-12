import type { Mod } from '../types/warframe';
import { sanitizeDisplayTextKeepDamageTokens } from './damageTypeTokens';
import { pickLocalizedJson, type DisplayLocale } from './localizedText';
import {
  UMBRA_SET_BONUS_DESCRIPTION,
  applyUmbraMultiplierToText,
  getUmbraSetMultiplier,
  isUmbraSelfScalingSetMod,
  parseSetStatsTiers,
  resolveModRankDescriptionText,
} from './umbraSet';

export interface ModCardDisplayTexts {
  mainDescription: string;
  setBonusDescription: string;
  effectiveSetRank: number;
}

export function getModCardDisplayTexts(
  mod: Mod,
  rank: number,
  opts: { umbraSetEquippedCount?: number; setRank?: number; locale?: DisplayLocale } = {},
): ModCardDisplayTexts {
  // Rules (umbra detection, set ranks) read the English mod; only the shown text is localized.
  const locale = opts.locale ?? 'en';
  const displayMod: Mod = {
    ...mod,
    description: pickLocalizedJson(mod.description, mod.description_de, locale),
    set_stats: pickLocalizedJson(mod.set_stats, mod.set_stats_de, locale),
  };
  const maxSetRank = mod.set_num_in_set ?? 0;
  const isUmbra = isUmbraSelfScalingSetMod(mod);
  const umbraCount = opts.umbraSetEquippedCount;

  const effectiveSetRank =
    isUmbra && umbraCount != null && maxSetRank > 0
      ? Math.min(Math.max(umbraCount, 1), maxSetRank)
      : (opts.setRank ?? (maxSetRank > 0 ? 1 : 0));

  const rankBody = resolveModRankDescriptionText(displayMod, rank);
  let mainDescription: string;

  if (isUmbra && umbraCount != null && umbraCount >= 2) {
    const multiplier = getUmbraSetMultiplier(mod, umbraCount);
    mainDescription = sanitizeDisplayTextKeepDamageTokens(
      applyUmbraMultiplierToText(rankBody, multiplier),
    );
  } else {
    mainDescription = sanitizeDisplayTextKeepDamageTokens(rankBody);
  }

  let setBonusDescription = '';
  if (isUmbra && maxSetRank > 0) {
    setBonusDescription = UMBRA_SET_BONUS_DESCRIPTION;
  } else if (displayMod.set_stats && maxSetRank > 0) {
    const setStats = parseSetStatsTiers(displayMod.set_stats);
    if (setStats?.length) {
      const idx = Math.min(Math.max(effectiveSetRank - 1, 0), setStats.length - 1);
      setBonusDescription = sanitizeDisplayTextKeepDamageTokens(setStats[idx] ?? '');
    }
  }

  return { mainDescription, setBonusDescription, effectiveSetRank };
}
