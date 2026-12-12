import path from 'path';

export const WOR_DB_PATH =
  process.env.WOR_DB_PATH?.trim() || path.join(process.env.DATA_DIR ?? './data', 'wor.db');

export const WOR_CATALOG_DB_PATH =
  process.env.WOR_CATALOG_DB_PATH?.trim() ||
  path.join(process.env.DATA_DIR ?? './data', 'wor-catalog.db');

export {
  ARTIFACT_PROMOTION_MAX,
  FACTIONS,
  FILTER_STAR_RATINGS,
  HERO_AWAKENING_MAX,
  HERO_AWAKENING_MIN_STARS,
  HERO_CLASSES,
  DEMON_LEVEL_MIN,
} from './constants.ts';
