import type { TFunction } from 'i18next';

export type ExitRowPhase = 'fill' | 'push';

export const STATUS_CYCLE = ['', 'Obtained', 'Complete'];
export const HELMINTH_CYCLE = ['', 'Yes'];

export const TAB_ORDER = [
  'Warframes',
  'Primary Weapons',
  'Secondary Weapons',
  'Melee Weapons',
  'Modular Weapons',
  'K-Drives',
  'Companions',
  'Companion Weapons',
  'Archwing Weapons',
  'Accessories',
  'Arcanes',
] as const;

/** i18n key suffix (under "warframe.worksheets.") for each worksheet name. */
const WORKSHEET_LABEL_KEYS: Record<string, string> = {
  Warframes: 'Warframes',
  'Primary Weapons': 'PrimaryWeapons',
  'Secondary Weapons': 'SecondaryWeapons',
  'Melee Weapons': 'MeleeWeapons',
  'Modular Weapons': 'ModularWeapons',
  'K-Drives': 'KDrives',
  Companions: 'Companions',
  'Companion Weapons': 'CompanionWeapons',
  'Archwing Weapons': 'ArchwingWeapons',
  Accessories: 'Accessories',
  Arcanes: 'Arcanes',
};

type Translate = TFunction;

/** Display label for a worksheet (the worksheet name itself stays English everywhere else). */
export function worksheetLabel(name: string, t: Translate): string {
  const key = WORKSHEET_LABEL_KEYS[name];
  return key ? t(`warframe.worksheets.${key}`, { defaultValue: name }) : name;
}

const COLUMN_NAMES = new Set(['Normal', 'Prime', 'Helminth']);

/** Display label for a worksheet column; unknown (custom) columns keep their stored name. */
export function warframeColumnLabel(name: string, t: Translate): string {
  return COLUMN_NAMES.has(name) ? t(`warframe.columns.${name}`, { defaultValue: name }) : name;
}

const STATUS_VALUES = new Set(['Obtained', 'Complete', 'Unavailable', 'Yes']);

/** Display label for a stored cell status; empty/unknown values are returned unchanged. */
export function warframeStatusLabel(value: string, t: Translate): string {
  return STATUS_VALUES.has(value) ? t(`warframe.status.${value}`, { defaultValue: value }) : value;
}
