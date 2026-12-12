import { createDbSingleton, log } from '@dark-avian-labs/server-kit';
import type { SqliteDatabase } from '@dark-avian-labs/server-kit';

import { WOR_CATALOG_DB_PATH, WOR_DB_PATH } from '../config.ts';
import { DEMON_LEVEL_MIN } from '../constants.ts';

export function ensureWorCatalogTables(db: SqliteDatabase): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS catalog_heroes (
      slug TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      class TEXT NOT NULL,
      faction TEXT NOT NULL,
      faction_secondary TEXT,
      rarity TEXT NOT NULL,
      star_rating INTEGER NOT NULL,
      damage_type TEXT,
      is_lord INTEGER NOT NULL DEFAULT 0,
      is_regular INTEGER NOT NULL DEFAULT 0,
      is_ancient INTEGER NOT NULL DEFAULT 0,
      is_limited INTEGER NOT NULL DEFAULT 0,
      source_flags TEXT,
      reference_tier TEXT,
      portrait_path TEXT,
      base_hp INTEGER,
      base_atk INTEGER,
      base_def INTEGER,
      base_mdef INTEGER,
      base_block INTEGER,
      base_cost INTEGER,
      base_atk_interval REAL,
      base_rr_auto REAL,
      base_rr_attack REAL,
      base_rr_attacked REAL,
      display_order INTEGER NOT NULL DEFAULT 0,
      active INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS catalog_artifacts (
      slug TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      class TEXT,
      rarity TEXT NOT NULL,
      star_rating INTEGER NOT NULL,
      exclusive_hero_slug TEXT,
      is_universal INTEGER NOT NULL DEFAULT 1,
      reference_tier TEXT,
      portrait_path TEXT,
      display_order INTEGER NOT NULL DEFAULT 0,
      active INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS catalog_demons (
      slug TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      rarity TEXT NOT NULL,
      star_rating INTEGER NOT NULL,
      faction_group TEXT,
      max_level INTEGER NOT NULL DEFAULT 5,
      portrait_path TEXT,
      display_order INTEGER NOT NULL DEFAULT 0,
      active INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS catalog_meta (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      last_import_at TEXT,
      source_hashes_json TEXT,
      catalog_version INTEGER NOT NULL DEFAULT 0
    );

    INSERT OR IGNORE INTO catalog_meta (id, catalog_version) VALUES (1, 0);
  `);
  ensureWorCatalogMigrations(db);
}

function ensureColumn(db: SqliteDatabase, table: string, column: string, ddl: string): void {
  const cols = db.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[];
  if (cols.some((col) => col.name === column)) return;
  try {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${ddl}`);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (!/duplicate column/i.test(message)) {
      throw error;
    }
  }
}

function ensureWorCatalogMigrations(db: SqliteDatabase): void {
  ensureColumn(db, 'catalog_artifacts', 'class', 'class TEXT');
  ensureColumn(db, 'catalog_heroes', 'faction_secondary', 'faction_secondary TEXT');
  ensureColumn(db, 'catalog_heroes', 'is_regular', 'is_regular INTEGER NOT NULL DEFAULT 0');
  ensureColumn(db, 'catalog_heroes', 'is_ancient', 'is_ancient INTEGER NOT NULL DEFAULT 0');
  ensureColumn(db, 'catalog_heroes', 'is_limited', 'is_limited INTEGER NOT NULL DEFAULT 0');
  ensureColumn(db, 'catalog_heroes', 'base_hp', 'base_hp INTEGER');
  ensureColumn(db, 'catalog_heroes', 'base_atk', 'base_atk INTEGER');
  ensureColumn(db, 'catalog_heroes', 'base_def', 'base_def INTEGER');
  ensureColumn(db, 'catalog_heroes', 'base_mdef', 'base_mdef INTEGER');
  ensureColumn(db, 'catalog_heroes', 'base_block', 'base_block INTEGER');
  ensureColumn(db, 'catalog_heroes', 'base_cost', 'base_cost INTEGER');
  ensureColumn(db, 'catalog_heroes', 'base_atk_interval', 'base_atk_interval REAL');
  ensureColumn(db, 'catalog_heroes', 'base_rr_auto', 'base_rr_auto REAL');
  ensureColumn(db, 'catalog_heroes', 'base_rr_attack', 'base_rr_attack REAL');
  ensureColumn(db, 'catalog_heroes', 'base_rr_attacked', 'base_rr_attacked REAL');
}

export function ensureWorAccountTables(db: SqliteDatabase): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS game_accounts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      clerk_user_id TEXT NOT NULL,
      account_name TEXT NOT NULL,
      is_active INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(clerk_user_id, account_name)
    );

    CREATE TABLE IF NOT EXISTS account_heroes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      account_id INTEGER NOT NULL,
      catalog_hero_slug TEXT,
      name TEXT NOT NULL,
      class TEXT NOT NULL,
      faction TEXT NOT NULL,
      faction_secondary TEXT,
      rarity TEXT NOT NULL,
      star_rating INTEGER NOT NULL DEFAULT 3,
      owned INTEGER NOT NULL DEFAULT 0,
      gauge_level INTEGER NOT NULL DEFAULT 0,
      display_order INTEGER NOT NULL DEFAULT 0,
      FOREIGN KEY (account_id) REFERENCES game_accounts(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS account_artifacts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      account_id INTEGER NOT NULL,
      catalog_artifact_slug TEXT,
      name TEXT NOT NULL,
      rarity TEXT NOT NULL,
      star_rating INTEGER NOT NULL DEFAULT 3,
      owned INTEGER NOT NULL DEFAULT 0,
      gauge_level INTEGER NOT NULL DEFAULT 0,
      display_order INTEGER NOT NULL DEFAULT 0,
      FOREIGN KEY (account_id) REFERENCES game_accounts(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS account_demons (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      account_id INTEGER NOT NULL,
      catalog_demon_slug TEXT,
      name TEXT NOT NULL,
      rarity TEXT NOT NULL,
      star_rating INTEGER NOT NULL DEFAULT 3,
      owned INTEGER NOT NULL DEFAULT 0,
      gauge_level INTEGER NOT NULL DEFAULT 0,
      display_order INTEGER NOT NULL DEFAULT 0,
      FOREIGN KEY (account_id) REFERENCES game_accounts(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_game_accounts_clerk_user ON game_accounts(clerk_user_id);
    CREATE INDEX IF NOT EXISTS idx_account_heroes_account ON account_heroes(account_id);
    CREATE INDEX IF NOT EXISTS idx_account_artifacts_account ON account_artifacts(account_id);
    CREATE INDEX IF NOT EXISTS idx_account_demons_account ON account_demons(account_id);
  `);
  ensureWorAccountMigrations(db);
}

export function ensureWorImportTables(db: SqliteDatabase): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS import_runs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      status TEXT NOT NULL,
      started_at TEXT NOT NULL DEFAULT (datetime('now')),
      finished_at TEXT,
      actor_hash TEXT,
      steps_json TEXT,
      error TEXT
    );

    CREATE TABLE IF NOT EXISTS import_lease (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      run_id INTEGER,
      locked_at TEXT,
      lock_token TEXT
    );

    INSERT OR IGNORE INTO import_lease (id) VALUES (1);
  `);
  ensureWorImportLeaseMigrations(db);
}

export function ensureWorCatalogDbTables(db: SqliteDatabase): void {
  ensureWorCatalogTables(db);
  ensureWorImportTables(db);
}

function ensureWorAccountMigrations(db: SqliteDatabase): void {
  ensureColumn(db, 'account_heroes', 'faction_secondary', 'faction_secondary TEXT');
  repairOwnedDemonMinLevel(db);
}

function repairOwnedDemonMinLevel(db: SqliteDatabase): void {
  const table = db
    .prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'account_demons'")
    .get();
  if (!table) return;
  db.prepare('UPDATE account_demons SET gauge_level = ? WHERE owned = 1 AND gauge_level < ?').run(
    DEMON_LEVEL_MIN,
    DEMON_LEVEL_MIN,
  );
}

function ensureWorImportLeaseMigrations(db: SqliteDatabase): void {
  const cols = db.prepare(`PRAGMA table_info(import_lease)`).all() as { name: string }[];
  if (cols.length === 0) return;
  if (cols.some((col) => col.name === 'lock_token')) return;
  try {
    db.exec(`ALTER TABLE import_lease ADD COLUMN lock_token TEXT`);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (!/duplicate column/i.test(message)) {
      throw error;
    }
  }
}

export function ensureWorCoreTables(db: SqliteDatabase): void {
  ensureWorCatalogTables(db);
  ensureWorAccountTables(db);
}

const REQUIRED_WOR_TABLES = [
  'catalog_heroes',
  'catalog_artifacts',
  'catalog_demons',
  'catalog_meta',
  'game_accounts',
  'account_heroes',
  'account_artifacts',
  'account_demons',
] as const;

const REQUIRED_WOR_CATALOG_TABLES = [
  'catalog_heroes',
  'catalog_artifacts',
  'catalog_demons',
  'catalog_meta',
  'import_runs',
  'import_lease',
] as const;

function assertTablesExist(db: SqliteDatabase, tables: readonly string[], label: string): void {
  for (const table of tables) {
    const row = db
      .prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?")
      .get(table);
    if (!row) {
      throw new Error(
        `WoR ${label} database is missing required table "${table}". Run \`pnpm run db:init\` before starting the server.`,
      );
    }
  }
}

export function assertWorCoreTablesExist(db: SqliteDatabase): void {
  assertTablesExist(db, REQUIRED_WOR_TABLES, 'collection');
}

export function assertWorCatalogTablesExist(db: SqliteDatabase): void {
  assertTablesExist(db, REQUIRED_WOR_CATALOG_TABLES, 'catalog');
}

export function ensureWorSchemaMigrations(db: SqliteDatabase): void {
  ensureWorCatalogMigrations(db);
  ensureWorAccountMigrations(db);
}

export function ensureWorCatalogSchemaMigrations(db: SqliteDatabase): void {
  ensureWorCatalogMigrations(db);
  ensureWorImportLeaseMigrations(db);
}

function repairDuplicateActiveAccounts(db: SqliteDatabase): boolean {
  const duplicates = db
    .prepare(
      `SELECT clerk_user_id FROM game_accounts
        WHERE is_active = 1
        GROUP BY clerk_user_id HAVING COUNT(*) > 1`,
    )
    .all() as { clerk_user_id: string }[];
  if (duplicates.length === 0) return false;

  const transaction = db.transaction(() => {
    for (const { clerk_user_id } of duplicates) {
      const keep = db
        .prepare(
          `SELECT id FROM game_accounts
            WHERE clerk_user_id = ? AND is_active = 1
            ORDER BY id ASC LIMIT 1`,
        )
        .get(clerk_user_id) as { id: number };
      db.prepare(
        `UPDATE game_accounts SET is_active = 0
          WHERE clerk_user_id = ? AND is_active = 1 AND id != ?`,
      ).run(clerk_user_id, keep.id);
    }
  });
  transaction();
  log(
    'warn',
    'wor schema: repaired duplicate active accounts before creating idx_game_accounts_single_active',
    {
      users: duplicates.length,
    },
  );
  return true;
}

export function ensureSingleActiveAccountIndex(db: SqliteDatabase): void {
  const row = db
    .prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='game_accounts'")
    .get();
  if (!row) return;

  repairDuplicateActiveAccounts(db);

  try {
    db.exec(
      `CREATE UNIQUE INDEX IF NOT EXISTS idx_game_accounts_single_active
         ON game_accounts(clerk_user_id) WHERE is_active = 1`,
    );
  } catch (error) {
    throw new Error(
      `Failed to create idx_game_accounts_single_active: ${
        error instanceof Error ? error.message : String(error)
      }`,
    );
  }
}

export function resetWorSchema(db: SqliteDatabase, confirmReset: boolean): void {
  if (!confirmReset) return;
  db.pragma('foreign_keys = ON');
  db.exec(`
    DROP TABLE IF EXISTS account_demons;
    DROP TABLE IF EXISTS account_artifacts;
    DROP TABLE IF EXISTS account_heroes;
    DROP TABLE IF EXISTS game_accounts;
    DROP TABLE IF EXISTS catalog_meta;
    DROP TABLE IF EXISTS catalog_demons;
    DROP TABLE IF EXISTS catalog_artifacts;
    DROP TABLE IF EXISTS catalog_heroes;
  `);
  ensureWorCoreTables(db);
  ensureSingleActiveAccountIndex(db);
}

export function resetWorCatalogSchema(db: SqliteDatabase, confirmReset: boolean): void {
  if (!confirmReset) return;
  db.pragma('foreign_keys = ON');
  db.exec(`
    DROP TABLE IF EXISTS import_runs;
    DROP TABLE IF EXISTS import_lease;
    DROP TABLE IF EXISTS catalog_meta;
    DROP TABLE IF EXISTS catalog_demons;
    DROP TABLE IF EXISTS catalog_artifacts;
    DROP TABLE IF EXISTS catalog_heroes;
  `);
  ensureWorCatalogDbTables(db);
}

export function createSchema(db: SqliteDatabase): void {
  db.pragma('foreign_keys = ON');
  ensureWorCoreTables(db);
  ensureSingleActiveAccountIndex(db);
}

export function createCatalogSchema(db: SqliteDatabase): void {
  db.pragma('foreign_keys = ON');
  ensureWorCatalogDbTables(db);
}

const { getDb, closeDb } = createDbSingleton(WOR_DB_PATH, {
  onOpen: (db: SqliteDatabase) => {
    createSchema(db);
  },
});

const { getDb: getCatalogDb, closeDb: closeCatalogDb } = createDbSingleton(WOR_CATALOG_DB_PATH, {
  onOpen: (db: SqliteDatabase) => {
    createCatalogSchema(db);
  },
});

export { getDb, closeDb, getCatalogDb, closeCatalogDb };
