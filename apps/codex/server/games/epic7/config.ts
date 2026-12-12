import path from 'path';

export const EPIC7_DB_PATH =
  process.env.EPIC7_DB_PATH?.trim() || path.join(process.env.DATA_DIR ?? './data', 'epic7.db');

export {
  ARTIFACT_CLASSES,
  ARTIFACT_GAUGE_MAX,
  ELEMENTS,
  HERO_CLASSES,
  HERO_RATINGS,
} from './constants.ts';
