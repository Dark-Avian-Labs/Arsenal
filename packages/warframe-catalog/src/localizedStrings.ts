import type { SqliteDatabase } from '@dark-avian-labs/server-kit';

/**
 * Display-only catalog localizations. English stays the source of truth for
 * every key, name, description, parser and comparison; these strings are only
 * shown on top of it, with English as the fallback when a row is missing.
 */
export const CATALOG_DISPLAY_LOCALES = ['de'] as const;
export type CatalogDisplayLocale = (typeof CATALOG_DISPLAY_LOCALES)[number];

/** Public export categories that carry localized names and descriptions. */
export const LOCALIZED_EXPORT_CATEGORIES = [
  'ExportWarframes',
  'ExportWeapons',
  'ExportSentinels',
  'ExportUpgrades',
  'ExportRelicArcane',
] as const;

export const LOCALIZED_STRINGS_SCHEMA_SQL = `
    CREATE TABLE IF NOT EXISTS localized_strings (
      unique_name TEXT NOT NULL,
      locale TEXT NOT NULL,
      name TEXT,
      description TEXT,
      passive_description TEXT,
      PRIMARY KEY (unique_name, locale)
    );
    CREATE INDEX IF NOT EXISTS idx_localized_strings_locale ON localized_strings(locale);
  `;

export interface LocalizedStringRow {
  unique_name: string;
  name: string | null;
  description: string | null;
  passive_description: string | null;
}

type ExportItem = Record<string, unknown>;

function str(value: unknown): string | null {
  return typeof value === 'string' && value.trim() !== '' ? value : null;
}

/** Same JSON shape as mods.description (per-rank strings) so the UI can swap it in. */
export function buildModDescription(item: ExportItem): string | null {
  const baseDesc = item.description as string[] | undefined;
  const levelStats = item.levelStats as Array<{ stats?: string[] }> | undefined;
  if (levelStats) {
    const levelDescs = levelStats.map((ls) => {
      const stats = ls.stats;
      if (Array.isArray(stats) && stats.length > 0) {
        return stats.join('\n').replace(/\r\n/g, '\n').trim();
      }
      return '';
    });
    const hasLevelDescs = levelDescs.some((d) => d.length > 0);
    if (baseDesc && Array.isArray(baseDesc) && hasLevelDescs) {
      const prefix = baseDesc.join('\n').replace(/\r\n/g, '\n').trim();
      return JSON.stringify(levelDescs.map((ld) => (ld ? `${prefix} ${ld}` : prefix)));
    }
    if (hasLevelDescs) return JSON.stringify(levelDescs);
    if (baseDesc) return JSON.stringify(baseDesc);
    return null;
  }
  return baseDesc ? JSON.stringify(baseDesc) : null;
}

/**
 * Builds localized rows from the localized export files, keyed by uniqueName.
 * Shapes mirror the English columns: plain text for warframes, abilities,
 * weapons and companions; mods use the mods.description JSON shape; arcanes
 * store their localized levelStats JSON (arcanes.level_stats shape); mod sets
 * store their localized stats JSON (mod_sets.stats shape).
 */
export function buildLocalizedRows(
  exportsByCategory: Partial<Record<string, Record<string, unknown[]>>>,
): LocalizedStringRow[] {
  const rows = new Map<string, LocalizedStringRow>();
  const put = (
    uniqueName: unknown,
    name: string | null,
    description: string | null,
    passive: string | null = null,
  ): void => {
    if (typeof uniqueName !== 'string' || !uniqueName) return;
    if (!name && !description && !passive) return;
    rows.set(uniqueName, {
      unique_name: uniqueName,
      name,
      description,
      passive_description: passive,
    });
  };

  const warframes = exportsByCategory.ExportWarframes;
  if (warframes) {
    for (const item of (warframes.ExportWarframes ?? []) as ExportItem[]) {
      put(item.uniqueName, str(item.name), str(item.description), str(item.passiveDescription));
      for (const ab of (Array.isArray(item.abilities) ? item.abilities : []) as ExportItem[]) {
        put(
          ab.abilityUniqueName ?? ab.uniqueName,
          str(ab.abilityName) ?? str(ab.name),
          str(ab.description),
        );
      }
    }
    for (const ab of (warframes.ExportAbilities ?? []) as ExportItem[]) {
      put(
        ab.abilityUniqueName ?? ab.uniqueName,
        str(ab.abilityName) ?? str(ab.name),
        str(ab.description),
      );
    }
  }

  for (const [category, key] of [
    ['ExportWeapons', 'ExportWeapons'],
    ['ExportSentinels', 'ExportSentinels'],
  ] as const) {
    const data = exportsByCategory[category];
    if (!data) continue;
    for (const item of (data[key] ?? []) as ExportItem[]) {
      put(item.uniqueName, str(item.name), str(item.description));
    }
  }

  const upgrades = exportsByCategory.ExportUpgrades;
  if (upgrades) {
    for (const item of (upgrades.ExportUpgrades ?? []) as ExportItem[]) {
      put(item.uniqueName, str(item.name), buildModDescription(item));
    }
    for (const item of (upgrades.ExportModSet ?? []) as ExportItem[]) {
      put(item.uniqueName, null, item.stats ? JSON.stringify(item.stats) : null);
    }
  }

  const relicArcane = exportsByCategory.ExportRelicArcane;
  if (relicArcane) {
    for (const item of (relicArcane.ExportRelicArcane ?? []) as ExportItem[]) {
      if (typeof item.uniqueName !== 'string' || !item.uniqueName.includes('CosmeticEnhancer')) {
        continue;
      }
      put(
        item.uniqueName,
        str(item.name),
        item.levelStats ? JSON.stringify(item.levelStats) : null,
      );
    }
  }

  return [...rows.values()];
}

export function ensureLocalizedStringsTable(db: SqliteDatabase): void {
  db.exec(LOCALIZED_STRINGS_SCHEMA_SQL);
}

/**
 * Writes localized rows. With replaceAll, stale rows of that locale are
 * removed first (used when every localized export was available).
 */
export function writeLocalizedStrings(
  db: SqliteDatabase,
  locale: CatalogDisplayLocale,
  rows: LocalizedStringRow[],
  options?: { replaceAll?: boolean },
): number {
  const upsert = db.prepare(`
    INSERT INTO localized_strings (unique_name, locale, name, description, passive_description)
    VALUES (?, ?, ?, ?, ?)
    ON CONFLICT(unique_name, locale) DO UPDATE SET
      name = excluded.name,
      description = excluded.description,
      passive_description = excluded.passive_description
  `);
  const tx = db.transaction(() => {
    if (options?.replaceAll) {
      db.prepare('DELETE FROM localized_strings WHERE locale = ?').run(locale);
    }
    for (const row of rows) {
      upsert.run(row.unique_name, locale, row.name, row.description, row.passive_description);
    }
  });
  tx();
  return rows.length;
}

const localizedTableCache = new WeakMap<SqliteDatabase, boolean>();

/** True when the catalog DB has the localized_strings table (cached per handle). */
export function hasLocalizedStringsTable(db: SqliteDatabase): boolean {
  const cached = localizedTableCache.get(db);
  if (cached) return true;
  const row = db
    .prepare(`SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'localized_strings'`)
    .get();
  const exists = row != null;
  if (exists) localizedTableCache.set(db, true);
  return exists;
}

function assertSqlRef(ref: string): string {
  if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(ref)) {
    throw new Error(`Refusing unsafe SQL identifier: ${ref}`);
  }
  return ref;
}

export interface LocalizedColumnsOptions {
  /** Column of the row holding the unique name (default unique_name). */
  uniqueNameColumn?: string;
  /** Output alias for the localized description (default description_de). */
  descriptionAlias?: string | null;
  /** Also return passive_description_de (warframes). */
  passive?: boolean;
  locale?: CatalogDisplayLocale;
}

/**
 * SELECT-list fragment (leading comma included) adding display-only localized
 * columns, e.g. name_de / description_de, via correlated primary-key lookups.
 * Returns '' when the DB has no localized_strings table, so callers stay EN-only.
 * Values are NULL when no translation exists; clients fall back to English.
 */
export function localizedColumnsSql(
  db: SqliteDatabase,
  tableRef: string,
  options: LocalizedColumnsOptions = {},
): string {
  if (!hasLocalizedStringsTable(db)) return '';
  const locale = options.locale ?? 'de';
  if (!(CATALOG_DISPLAY_LOCALES as readonly string[]).includes(locale)) {
    throw new Error(`Unsupported display locale: ${locale}`);
  }
  const ref = `${assertSqlRef(tableRef)}.${assertSqlRef(options.uniqueNameColumn ?? 'unique_name')}`;
  const lookup = (column: string, alias: string): string =>
    `(SELECT ls.${column} FROM localized_strings ls WHERE ls.unique_name = ${ref} AND ls.locale = '${locale}') AS ${assertSqlRef(alias)}`;
  const parts = [lookup('name', `name_${locale}`)];
  const descriptionAlias =
    options.descriptionAlias === undefined ? `description_${locale}` : options.descriptionAlias;
  if (descriptionAlias) parts.push(lookup('description', descriptionAlias));
  if (options.passive) parts.push(lookup('passive_description', `passive_description_${locale}`));
  return `, ${parts.join(', ')}`;
}
