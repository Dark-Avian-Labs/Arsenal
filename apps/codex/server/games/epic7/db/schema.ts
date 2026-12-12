import { createDbSingleton, hashActor, log, maskActorHash } from '@dark-avian-labs/server-kit';
import type { SqliteDatabase } from '@dark-avian-labs/server-kit';

import { EPIC7_DB_PATH } from '../config.ts';

export function ensureEpic7CoreTables(db: SqliteDatabase): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS game_accounts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      clerk_user_id TEXT NOT NULL,
      account_name TEXT NOT NULL,
      is_active INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(clerk_user_id, account_name)
    );

    CREATE TABLE IF NOT EXISTS base_heroes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      class TEXT NOT NULL,
      element TEXT NOT NULL,
      star_rating INTEGER NOT NULL DEFAULT 5,
      display_order INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS base_artifacts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      class TEXT NOT NULL,
      star_rating INTEGER NOT NULL DEFAULT 5,
      display_order INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS account_heroes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      account_id INTEGER NOT NULL,
      base_hero_id INTEGER,
      name TEXT NOT NULL,
      class TEXT NOT NULL,
      element TEXT NOT NULL,
      star_rating INTEGER NOT NULL DEFAULT 5,
      rating TEXT NOT NULL DEFAULT '-',
      display_order INTEGER NOT NULL DEFAULT 0,
      FOREIGN KEY (account_id) REFERENCES game_accounts(id) ON DELETE CASCADE,
      FOREIGN KEY (base_hero_id) REFERENCES base_heroes(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS account_artifacts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      account_id INTEGER NOT NULL,
      base_artifact_id INTEGER,
      name TEXT NOT NULL,
      class TEXT NOT NULL,
      star_rating INTEGER NOT NULL DEFAULT 5,
      gauge_level INTEGER NOT NULL DEFAULT 0,
      display_order INTEGER NOT NULL DEFAULT 0,
      FOREIGN KEY (account_id) REFERENCES game_accounts(id) ON DELETE CASCADE,
      FOREIGN KEY (base_artifact_id) REFERENCES base_artifacts(id) ON DELETE SET NULL
    );

    CREATE INDEX IF NOT EXISTS idx_game_accounts_clerk_user ON game_accounts(clerk_user_id);
    CREATE INDEX IF NOT EXISTS idx_account_heroes_account ON account_heroes(account_id);
    CREATE INDEX IF NOT EXISTS idx_account_heroes_class ON account_heroes(class);
    CREATE INDEX IF NOT EXISTS idx_account_heroes_element ON account_heroes(element);
    CREATE INDEX IF NOT EXISTS idx_account_artifacts_account ON account_artifacts(account_id);
    CREATE INDEX IF NOT EXISTS idx_account_artifacts_class ON account_artifacts(class);
  `);
}

export function createSchema(db: SqliteDatabase): void {
  db.pragma('foreign_keys = ON');
  db.exec(`
    DROP TABLE IF EXISTS account_artifacts;
    DROP TABLE IF EXISTS account_heroes;
    DROP TABLE IF EXISTS game_accounts;
    DROP TABLE IF EXISTS base_artifacts;
    DROP TABLE IF EXISTS base_heroes;

    CREATE TABLE game_accounts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      clerk_user_id TEXT NOT NULL,
      account_name TEXT NOT NULL,
      is_active INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(clerk_user_id, account_name)
    );

    CREATE TABLE base_heroes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      class TEXT NOT NULL,
      element TEXT NOT NULL,
      star_rating INTEGER NOT NULL DEFAULT 5,
      display_order INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE base_artifacts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      class TEXT NOT NULL,
      star_rating INTEGER NOT NULL DEFAULT 5,
      display_order INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE account_heroes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      account_id INTEGER NOT NULL,
      base_hero_id INTEGER,
      name TEXT NOT NULL,
      class TEXT NOT NULL,
      element TEXT NOT NULL,
      star_rating INTEGER NOT NULL DEFAULT 5,
      rating TEXT NOT NULL DEFAULT '-',
      display_order INTEGER NOT NULL DEFAULT 0,
      FOREIGN KEY (account_id) REFERENCES game_accounts(id) ON DELETE CASCADE,
      FOREIGN KEY (base_hero_id) REFERENCES base_heroes(id) ON DELETE SET NULL
    );

    CREATE TABLE account_artifacts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      account_id INTEGER NOT NULL,
      base_artifact_id INTEGER,
      name TEXT NOT NULL,
      class TEXT NOT NULL,
      star_rating INTEGER NOT NULL DEFAULT 5,
      gauge_level INTEGER NOT NULL DEFAULT 0,
      display_order INTEGER NOT NULL DEFAULT 0,
      FOREIGN KEY (account_id) REFERENCES game_accounts(id) ON DELETE CASCADE,
      FOREIGN KEY (base_artifact_id) REFERENCES base_artifacts(id) ON DELETE SET NULL
    );

    CREATE INDEX idx_game_accounts_clerk_user ON game_accounts(clerk_user_id);
    CREATE UNIQUE INDEX idx_game_accounts_single_active
      ON game_accounts(clerk_user_id) WHERE is_active = 1;
    CREATE INDEX idx_account_heroes_account ON account_heroes(account_id);
    CREATE INDEX idx_account_heroes_class ON account_heroes(class);
    CREATE INDEX idx_account_heroes_element ON account_heroes(element);
    CREATE INDEX idx_account_artifacts_account ON account_artifacts(account_id);
    CREATE INDEX idx_account_artifacts_class ON account_artifacts(class);
  `);
}

function hasTable(db: SqliteDatabase, name: string): boolean {
  const row = db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(name);
  return !!row;
}

export type UniqueIndexOutcome = 'created' | 'blocked_by_duplicates' | 'failed' | 'skipped';

export type UniqueIndexStatus = {
  idx_base_heroes_name_unique: UniqueIndexOutcome;
  idx_base_artifacts_name_unique: UniqueIndexOutcome;
};

export function ensureUniqueBaseNameIndexes(db: SqliteDatabase): UniqueIndexStatus {
  const status: UniqueIndexStatus = {
    idx_base_heroes_name_unique: 'skipped',
    idx_base_artifacts_name_unique: 'skipped',
  };
  const heroTableExists = hasTable(db, 'base_heroes');
  if (heroTableExists) {
    const heroDup = db
      .prepare('SELECT name FROM base_heroes GROUP BY name HAVING COUNT(*) > 1 LIMIT 1')
      .get() as { name: string } | undefined;
    if (heroDup) {
      status.idx_base_heroes_name_unique = 'blocked_by_duplicates';
      log('warn', 'epic7 schema: skipping idx_base_heroes_name_unique, duplicate base hero name', {
        name: heroDup.name,
      });
    } else {
      try {
        db.exec(
          'CREATE UNIQUE INDEX IF NOT EXISTS idx_base_heroes_name_unique ON base_heroes(name)',
        );
        status.idx_base_heroes_name_unique = 'created';
      } catch (error) {
        status.idx_base_heroes_name_unique = 'failed';
        log('error', 'epic7 schema: failed to create idx_base_heroes_name_unique', {
          error: error instanceof Error ? error.message : String(error),
        });
      }
    }
  }
  const artifactTableExists = hasTable(db, 'base_artifacts');
  if (artifactTableExists) {
    const artifactDup = db
      .prepare('SELECT name FROM base_artifacts GROUP BY name HAVING COUNT(*) > 1 LIMIT 1')
      .get() as { name: string } | undefined;
    if (artifactDup) {
      status.idx_base_artifacts_name_unique = 'blocked_by_duplicates';
      log(
        'warn',
        'epic7 schema: skipping idx_base_artifacts_name_unique, duplicate base artifact name',
        {
          name: artifactDup.name,
        },
      );
    } else {
      try {
        db.exec(
          'CREATE UNIQUE INDEX IF NOT EXISTS idx_base_artifacts_name_unique ON base_artifacts(name)',
        );
        status.idx_base_artifacts_name_unique = 'created';
      } catch (error) {
        status.idx_base_artifacts_name_unique = 'failed';
        log('error', 'epic7 schema: failed to create idx_base_artifacts_name_unique', {
          error: error instanceof Error ? error.message : String(error),
        });
      }
    }
  }
  return status;
}

export function ensureSingleActiveAccountIndex(db: SqliteDatabase): UniqueIndexOutcome {
  if (!hasTable(db, 'game_accounts')) {
    return 'skipped';
  }
  const duplicate = db
    .prepare(
      `SELECT clerk_user_id FROM game_accounts
        WHERE is_active = 1
        GROUP BY clerk_user_id HAVING COUNT(*) > 1 LIMIT 1`,
    )
    .get() as { clerk_user_id: string } | undefined;
  if (duplicate) {
    log(
      'warn',
      'epic7 schema: skipping idx_game_accounts_single_active, a user has multiple active accounts',
      {
        user: maskActorHash(hashActor(duplicate.clerk_user_id)),
      },
    );
    return 'blocked_by_duplicates';
  }
  try {
    db.exec(
      `CREATE UNIQUE INDEX IF NOT EXISTS idx_game_accounts_single_active
         ON game_accounts(clerk_user_id) WHERE is_active = 1`,
    );
    return 'created';
  } catch (error) {
    log('error', 'epic7 schema: failed to create idx_game_accounts_single_active', {
      error: error instanceof Error ? error.message : String(error),
    });
    return 'failed';
  }
}

const { getDb, closeDb } = createDbSingleton(EPIC7_DB_PATH, {
  onOpen: (db: SqliteDatabase) => {
    ensureEpic7CoreTables(db);
    ensureUniqueBaseNameIndexes(db);
    ensureSingleActiveAccountIndex(db);
  },
});
export { getDb, closeDb };
