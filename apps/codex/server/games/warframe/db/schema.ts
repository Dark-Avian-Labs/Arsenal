import { createDbSingleton } from '@dark-avian-labs/server-kit';
import type { SqliteDatabase } from '@dark-avian-labs/server-kit';

import { WARFRAME_DB_PATH } from '../config.ts';

export function ensureWarframeCoreTables(db: SqliteDatabase): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS worksheets (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      clerk_user_id TEXT NOT NULL,
      name TEXT NOT NULL,
      display_order INTEGER NOT NULL DEFAULT 0,
      UNIQUE(clerk_user_id, name)
    );

    CREATE TABLE IF NOT EXISTS columns (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      worksheet_id INTEGER NOT NULL,
      name TEXT NOT NULL,
      display_order INTEGER NOT NULL DEFAULT 0,
      FOREIGN KEY (worksheet_id) REFERENCES worksheets(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS rows (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      worksheet_id INTEGER NOT NULL,
      item_name TEXT NOT NULL,
      display_order INTEGER NOT NULL DEFAULT 0,
      market_href TEXT,
      market_href_prime TEXT,
      FOREIGN KEY (worksheet_id) REFERENCES worksheets(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS cell_values (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      row_id INTEGER NOT NULL,
      column_id INTEGER NOT NULL,
      value TEXT NOT NULL DEFAULT '',
      FOREIGN KEY (row_id) REFERENCES rows(id) ON DELETE CASCADE,
      FOREIGN KEY (column_id) REFERENCES columns(id) ON DELETE CASCADE,
      UNIQUE(row_id, column_id)
    );

    CREATE TABLE IF NOT EXISTS user_settings (
      clerk_user_id TEXT NOT NULL,
      setting_key TEXT NOT NULL,
      setting_value TEXT NOT NULL,
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      PRIMARY KEY (clerk_user_id, setting_key)
    );

    CREATE INDEX IF NOT EXISTS idx_worksheets_clerk_user ON worksheets(clerk_user_id);
    CREATE INDEX IF NOT EXISTS idx_columns_worksheet ON columns(worksheet_id);
    CREATE INDEX IF NOT EXISTS idx_rows_worksheet ON rows(worksheet_id);
    CREATE INDEX IF NOT EXISTS idx_cell_values_row ON cell_values(row_id);
    CREATE INDEX IF NOT EXISTS idx_cell_values_column ON cell_values(column_id);
  `);
}

export function createSchema(db: SqliteDatabase, confirmReset: boolean): void {
  db.pragma('foreign_keys = ON');
  if (!confirmReset) return;
  db.exec(`
    DROP TABLE IF EXISTS cell_values;
    DROP TABLE IF EXISTS rows;
    DROP TABLE IF EXISTS columns;
    DROP TABLE IF EXISTS worksheets;
  `);
  db.exec(`
    CREATE TABLE worksheets (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      clerk_user_id TEXT NOT NULL,
      name TEXT NOT NULL,
      display_order INTEGER NOT NULL DEFAULT 0,
      UNIQUE(clerk_user_id, name)
    );

    CREATE TABLE columns (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      worksheet_id INTEGER NOT NULL,
      name TEXT NOT NULL,
      display_order INTEGER NOT NULL DEFAULT 0,
      FOREIGN KEY (worksheet_id) REFERENCES worksheets(id) ON DELETE CASCADE
    );

    CREATE TABLE rows (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      worksheet_id INTEGER NOT NULL,
      item_name TEXT NOT NULL,
      display_order INTEGER NOT NULL DEFAULT 0,
      market_href TEXT,
      market_href_prime TEXT,
      FOREIGN KEY (worksheet_id) REFERENCES worksheets(id) ON DELETE CASCADE
    );

    CREATE TABLE cell_values (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      row_id INTEGER NOT NULL,
      column_id INTEGER NOT NULL,
      value TEXT NOT NULL DEFAULT '',
      FOREIGN KEY (row_id) REFERENCES rows(id) ON DELETE CASCADE,
      FOREIGN KEY (column_id) REFERENCES columns(id) ON DELETE CASCADE,
      UNIQUE(row_id, column_id)
    );

    CREATE INDEX idx_worksheets_clerk_user ON worksheets(clerk_user_id);
    CREATE INDEX idx_columns_worksheet ON columns(worksheet_id);
    CREATE INDEX idx_rows_worksheet ON rows(worksheet_id);
    CREATE INDEX idx_cell_values_row ON cell_values(row_id);
    CREATE INDEX idx_cell_values_column ON cell_values(column_id);
  `);
}

export function ensureWarframeRowMarketHrefColumns(db: SqliteDatabase): void {
  const cols = db.prepare(`PRAGMA table_info(rows)`).all() as { name: string }[];
  if (!cols.some((c) => c.name === 'market_href')) {
    db.exec('ALTER TABLE rows ADD COLUMN market_href TEXT');
  }
  if (!cols.some((c) => c.name === 'market_href_prime')) {
    db.exec('ALTER TABLE rows ADD COLUMN market_href_prime TEXT');
  }
}

export function ensureWarframeCatalogMasterTable(db: SqliteDatabase): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS catalog_rows (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      worksheet_name TEXT NOT NULL,
      canonical_key TEXT NOT NULL,
      item_name TEXT NOT NULL,
      display_order INTEGER NOT NULL DEFAULT 0,
      market_href TEXT,
      market_href_prime TEXT,
      active INTEGER NOT NULL DEFAULT 1,
      UNIQUE(worksheet_name, canonical_key)
    );
    CREATE INDEX IF NOT EXISTS idx_catalog_rows_worksheet ON catalog_rows(worksheet_name);
  `);
}

export function ensureWarframeCatalogActiveColumn(db: SqliteDatabase): void {
  const cols = db.prepare(`PRAGMA table_info(catalog_rows)`).all() as { name: string }[];
  if (!cols.some((c) => c.name === 'active')) {
    db.exec('ALTER TABLE catalog_rows ADD COLUMN active INTEGER NOT NULL DEFAULT 1');
  }
}

export function ensureWarframeCatalogMaxLevelColumn(db: SqliteDatabase): void {
  const cols = db.prepare(`PRAGMA table_info(catalog_rows)`).all() as { name: string }[];
  if (!cols.some((c) => c.name === 'max_level')) {
    db.exec('ALTER TABLE catalog_rows ADD COLUMN max_level INTEGER');
  }
}

/** Display-only German item name (EN item_name stays the key and fallback). */
export function ensureWarframeCatalogNameDeColumn(db: SqliteDatabase): void {
  const cols = db.prepare('PRAGMA table_info(catalog_rows)').all() as { name: string }[];
  if (cols.length > 0 && !cols.some((c) => c.name === 'item_name_de')) {
    db.exec('ALTER TABLE catalog_rows ADD COLUMN item_name_de TEXT');
  }
}

export function ensureWarframeRowOrphanColumn(db: SqliteDatabase): void {
  const cols = db.prepare(`PRAGMA table_info(rows)`).all() as { name: string }[];
  if (!cols.some((c) => c.name === 'orphaned')) {
    db.exec('ALTER TABLE rows ADD COLUMN orphaned INTEGER NOT NULL DEFAULT 0');
  }
}

export function ensureWarframeAdvancedProgressTable(db: SqliteDatabase): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS row_advanced_progress (
      row_id INTEGER PRIMARY KEY,
      level INTEGER NOT NULL DEFAULT 0,
      valence_percent INTEGER,
      has_element INTEGER NOT NULL DEFAULT 0,
      has_orokin INTEGER NOT NULL DEFAULT 0,
      has_arcane INTEGER NOT NULL DEFAULT 0,
      has_exilus INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (row_id) REFERENCES rows(id) ON DELETE CASCADE
    );
  `);
  const cols = db.prepare(`PRAGMA table_info(row_advanced_progress)`).all() as { name: string }[];
  const has = (name: string) => cols.some((c) => c.name === name);
  if (!has('level_prime'))
    db.exec('ALTER TABLE row_advanced_progress ADD COLUMN level_prime INTEGER');
  if (!has('valence_percent_prime'))
    db.exec('ALTER TABLE row_advanced_progress ADD COLUMN valence_percent_prime INTEGER');
  if (!has('has_element_prime'))
    db.exec('ALTER TABLE row_advanced_progress ADD COLUMN has_element_prime INTEGER');
  if (!has('has_orokin_prime'))
    db.exec('ALTER TABLE row_advanced_progress ADD COLUMN has_orokin_prime INTEGER');
  if (!has('has_arcane_prime'))
    db.exec('ALTER TABLE row_advanced_progress ADD COLUMN has_arcane_prime INTEGER');
  if (!has('has_exilus_prime'))
    db.exec('ALTER TABLE row_advanced_progress ADD COLUMN has_exilus_prime INTEGER');
}

const { getDb, closeDb } = createDbSingleton(WARFRAME_DB_PATH, {
  onOpen: (db) => {
    ensureWarframeCoreTables(db);
    ensureWarframeCatalogMasterTable(db);
    ensureWarframeCatalogActiveColumn(db);
    ensureWarframeCatalogMaxLevelColumn(db);
    ensureWarframeCatalogNameDeColumn(db);
    ensureWarframeRowMarketHrefColumns(db);
    ensureWarframeRowOrphanColumn(db);
    ensureWarframeAdvancedProgressTable(db);
  },
});
export { getDb, closeDb };
