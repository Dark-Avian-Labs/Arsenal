import type { TFunction } from 'i18next';

import {
  CLASS_DISPLAY_NAMES as CLASS_NAMES,
  ELEMENT_DISPLAY_NAMES as ELEMENT_NAMES,
} from '../../../server/games/epic7/constants';
import type { ClassKey, ElementKey } from '../../../server/games/epic7/constants';

type Translate = TFunction;

/** Display name of a hero/artifact class key (the key itself stays English in data). */
export function epic7ClassLabel(key: string, t: Translate): string {
  return t(`epic7.classes.${key}`, { defaultValue: CLASS_NAMES[key as ClassKey] ?? key });
}

/** Display name of an element key. */
export function epic7ElementLabel(key: string, t: Translate): string {
  return t(`epic7.elements.${key}`, { defaultValue: ELEMENT_NAMES[key as ElementKey] ?? key });
}
