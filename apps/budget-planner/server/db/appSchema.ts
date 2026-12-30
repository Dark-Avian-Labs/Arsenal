import {
  runUserVersionMigrations,
  type SchemaMigration,
  type SqliteDatabase,
} from '@dark-avian-labs/server-kit';

import {
  ACCOUNT_COLORS,
  DEFAULT_ACCOUNT_COLOR,
  remapAccountColor,
} from '../../shared/accountColors.ts';

export type MemberRole = 'owner' | 'editor' | 'viewer';
export type EntryKind = 'expense' | 'income' | 'credit';
export type EntryFrequency = 'monthly' | 'quarterly' | 'halfyearly' | 'yearly' | 'once';

const ENTRIES_DDL = `
  id TEXT PRIMARY KEY,
  plan_id TEXT NOT NULL REFERENCES plans(id) ON DELETE CASCADE,
  category_id TEXT NOT NULL REFERENCES categories(id) ON DELETE CASCADE,
  account_id TEXT REFERENCES accounts(id) ON DELETE SET NULL,
  name TEXT NOT NULL,
  amount_cents INTEGER NOT NULL CHECK (amount_cents >= 0),
  kind TEXT NOT NULL CHECK (kind IN ('expense', 'income', 'credit')),
  frequency TEXT NOT NULL CHECK (frequency IN ('monthly', 'quarterly', 'halfyearly', 'yearly', 'once')),
  due_day INTEGER NOT NULL CHECK (due_day >= 1 AND due_day <= 31),
  due_month INTEGER CHECK (due_month IS NULL OR (due_month >= 1 AND due_month <= 12)),
  due_year INTEGER CHECK (due_year IS NULL OR (due_year >= 2000 AND due_year <= 2100)),
  comment TEXT,
  provider TEXT,
  end_date TEXT,
  final_amount_cents INTEGER CHECK (final_amount_cents IS NULL OR final_amount_cents >= 0),
  archived_at TEXT,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
`;

const APP_SCHEMA_MIGRATIONS: readonly SchemaMigration<SqliteDatabase>[] = [
  {
    version: 1,
    name: 'entries-halfyearly-frequency',
    foreignKeysOff: true,
    up: (db) => migrateEntriesHalfyearlyFrequency(db),
  },
  {
    version: 2,
    name: 'accounts-color-column',
    up: (db) => migrateAccountsColor(db),
  },
  {
    version: 3,
    name: 'accounts-color-ladder',
    up: (db) => migrateAccountColorLadder(db),
  },
  {
    version: 4,
    name: 'entries-once-frequency',
    foreignKeysOff: true,
    up: (db) => migrateEntriesOnceFrequency(db),
  },
  {
    version: 5,
    name: 'entries-archived-at',
    up: (db) => migrateEntriesArchivedAt(db),
  },
  {
    version: 6,
    name: 'pending-invite-uniqueness',
    up: (db) => migratePendingInviteUniqueness(db),
  },
  {
    version: 7,
    name: 'entries-provider',
    up: (db) => migrateEntriesProvider(db),
  },
  {
    version: 8,
    name: 'dated-amounts-and-shared-accounts',
    up: (db) =>
      db.exec(`
        ALTER TABLE entries ADD COLUMN start_date TEXT;
        ALTER TABLE entries ADD COLUMN amount_history TEXT NOT NULL DEFAULT '{}';
        ALTER TABLE accounts ADD COLUMN purpose TEXT NOT NULL DEFAULT 'personal';
        CREATE TABLE contributions(
          account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
          period TEXT NOT NULL,
          first_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
          second_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
          share INTEGER NOT NULL CHECK(share BETWEEN 0 AND 10000),
          first_cents INTEGER,
          PRIMARY KEY(account_id,period)
        );
      `),
  },
];

export function createAppSchema(db: SqliteDatabase): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      clerk_user_id TEXT NOT NULL UNIQUE,
      email TEXT NOT NULL,
      locale TEXT NOT NULL DEFAULT 'en',
      default_plan_id TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS plans (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      currency TEXT NOT NULL DEFAULT 'EUR',
      owner_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS plan_members (
      plan_id TEXT NOT NULL REFERENCES plans(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      role TEXT NOT NULL CHECK (role IN ('owner', 'editor', 'viewer')),
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      PRIMARY KEY (plan_id, user_id)
    );

    CREATE INDEX IF NOT EXISTS idx_plan_members_user ON plan_members(user_id);

    CREATE TABLE IF NOT EXISTS plan_invites (
      id TEXT PRIMARY KEY,
      plan_id TEXT NOT NULL REFERENCES plans(id) ON DELETE CASCADE,
      email TEXT NOT NULL,
      role TEXT NOT NULL CHECK (role IN ('editor', 'viewer')),
      token TEXT NOT NULL UNIQUE,
      invited_by TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      expires_at TEXT NOT NULL,
      accepted_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_plan_invites_token ON plan_invites(token);
    CREATE INDEX IF NOT EXISTS idx_plan_invites_email ON plan_invites(email);

    CREATE TABLE IF NOT EXISTS categories (
      id TEXT PRIMARY KEY,
      plan_id TEXT NOT NULL REFERENCES plans(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      sort_order INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_categories_plan ON categories(plan_id, sort_order);

    CREATE TABLE IF NOT EXISTS accounts (
      id TEXT PRIMARY KEY,
      plan_id TEXT NOT NULL REFERENCES plans(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      color TEXT NOT NULL DEFAULT '${DEFAULT_ACCOUNT_COLOR}',
      sort_order INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_accounts_plan ON accounts(plan_id, sort_order);

    CREATE TABLE IF NOT EXISTS entries (
      ${ENTRIES_DDL}
    );

    CREATE INDEX IF NOT EXISTS idx_entries_plan ON entries(plan_id, category_id, sort_order);
  `);

  runUserVersionMigrations(db, APP_SCHEMA_MIGRATIONS);
}

function migrateAccountsColor(db: SqliteDatabase): void {
  const cols = db.prepare(`PRAGMA table_info(accounts)`).all() as Array<{ name: string }>;
  if (cols.some((c) => c.name === 'color')) return;

  db.exec(`ALTER TABLE accounts ADD COLUMN color TEXT NOT NULL DEFAULT '${DEFAULT_ACCOUNT_COLOR}'`);

  const accounts = db
    .prepare(`SELECT id, plan_id FROM accounts ORDER BY plan_id, sort_order, name`)
    .all() as Array<{ id: string; plan_id: string }>;

  const update = db.prepare(`UPDATE accounts SET color = ? WHERE id = ?`);
  const counts = new Map<string, number>();
  const tx = db.transaction(() => {
    for (const account of accounts) {
      const index = counts.get(account.plan_id) ?? 0;
      counts.set(account.plan_id, index + 1);
      const color = ACCOUNT_COLORS[index % ACCOUNT_COLORS.length]!;
      update.run(color, account.id);
    }
  });
  tx();
}

function migrateAccountColorLadder(db: SqliteDatabase): void {
  const table = db
    .prepare(`SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'accounts'`)
    .get() as { name: string } | undefined;
  if (!table) return;

  const cols = db.prepare(`PRAGMA table_info(accounts)`).all() as Array<{ name: string }>;
  if (!cols.some((c) => c.name === 'color')) return;

  const rows = db.prepare(`SELECT id, color FROM accounts`).all() as Array<{
    id: string;
    color: string;
  }>;
  const update = db.prepare(`UPDATE accounts SET color = ? WHERE id = ?`);
  const tx = db.transaction(() => {
    for (const row of rows) {
      const next = remapAccountColor(row.color);
      if (next && next !== row.color) update.run(next, row.id);
    }
  });
  tx();
}

function migrateEntriesHalfyearlyFrequency(db: SqliteDatabase): void {
  const row = db
    .prepare(`SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'entries'`)
    .get() as { sql: string } | undefined;
  if (!row?.sql || row.sql.includes("'halfyearly'") || row.sql.includes("'once'")) return;

  rebuildEntriesTable(db, false);
}

function migrateEntriesOnceFrequency(db: SqliteDatabase): void {
  const row = db
    .prepare(`SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'entries'`)
    .get() as { sql: string } | undefined;
  if (!row?.sql) return;

  const cols = db.prepare(`PRAGMA table_info(entries)`).all() as Array<{ name: string }>;
  const hasDueYear = cols.some((c) => c.name === 'due_year');
  const hasOnce = row.sql.includes("'once'");

  if (hasOnce && hasDueYear) return;

  if (!hasOnce) {
    rebuildEntriesTable(db, true);
    return;
  }

  if (!hasDueYear) {
    db.exec(
      `ALTER TABLE entries ADD COLUMN due_year INTEGER CHECK (due_year IS NULL OR (due_year >= 2000 AND due_year <= 2100))`,
    );
  }
}

function migrateEntriesArchivedAt(db: SqliteDatabase): void {
  const cols = db.prepare(`PRAGMA table_info(entries)`).all() as Array<{ name: string }>;
  if (!cols.some((c) => c.name === 'archived_at')) {
    db.exec(`ALTER TABLE entries ADD COLUMN archived_at TEXT`);
  }
  db.exec(`CREATE INDEX IF NOT EXISTS idx_entries_archived ON entries(plan_id, archived_at)`);
}

function migrateEntriesProvider(db: SqliteDatabase): void {
  const cols = db.prepare(`PRAGMA table_info(entries)`).all() as Array<{ name: string }>;
  if (cols.length === 0 || cols.some((column) => column.name === 'provider')) return;
  db.exec(`ALTER TABLE entries ADD COLUMN provider TEXT`);
}

function migratePendingInviteUniqueness(db: SqliteDatabase): void {
  const tables = db
    .prepare(`SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'plan_invites'`)
    .get() as { name: string } | undefined;
  if (!tables) return;

  db.exec(`DROP INDEX IF EXISTS idx_plan_invites_pending_email`);
  db.exec(`UPDATE plan_invites SET email = lower(email) WHERE email != lower(email)`);
  db.exec(`
    DELETE FROM plan_invites
    WHERE accepted_at IS NULL
      AND rowid NOT IN (
        SELECT MAX(rowid)
        FROM plan_invites
        WHERE accepted_at IS NULL
        GROUP BY plan_id, email
      );
    CREATE UNIQUE INDEX IF NOT EXISTS idx_plan_invites_pending_email
      ON plan_invites(plan_id, email) WHERE accepted_at IS NULL;
  `);
}

function rebuildEntriesTable(db: SqliteDatabase, includeOnce: boolean): void {
  const existingCols = db.prepare(`PRAGMA table_info(entries)`).all() as Array<{ name: string }>;
  const hasArchivedAt = existingCols.some((c) => c.name === 'archived_at');
  const frequencyCheck = includeOnce
    ? `('monthly', 'quarterly', 'halfyearly', 'yearly', 'once')`
    : `('monthly', 'quarterly', 'halfyearly', 'yearly')`;
  const dueYearCol = includeOnce
    ? `due_year INTEGER CHECK (due_year IS NULL OR (due_year >= 2000 AND due_year <= 2100)),`
    : '';
  const dueYearSelect = includeOnce ? 'NULL AS due_year,' : '';
  const dueYearInsert = includeOnce ? 'due_year,' : '';
  const archivedSelect = hasArchivedAt ? 'archived_at,' : 'NULL AS archived_at,';

  db.pragma('foreign_keys = OFF');
  try {
    const tx = db.transaction(() => {
      db.exec(`
      CREATE TABLE entries_new (
        id TEXT PRIMARY KEY,
        plan_id TEXT NOT NULL REFERENCES plans(id) ON DELETE CASCADE,
        category_id TEXT NOT NULL REFERENCES categories(id) ON DELETE CASCADE,
        account_id TEXT REFERENCES accounts(id) ON DELETE SET NULL,
        name TEXT NOT NULL,
        amount_cents INTEGER NOT NULL CHECK (amount_cents >= 0),
        kind TEXT NOT NULL CHECK (kind IN ('expense', 'income', 'credit')),
        frequency TEXT NOT NULL CHECK (frequency IN ${frequencyCheck}),
        due_day INTEGER NOT NULL CHECK (due_day >= 1 AND due_day <= 31),
        due_month INTEGER CHECK (due_month IS NULL OR (due_month >= 1 AND due_month <= 12)),
        ${dueYearCol}
        comment TEXT,
        end_date TEXT,
        final_amount_cents INTEGER CHECK (final_amount_cents IS NULL OR final_amount_cents >= 0),
        archived_at TEXT,
        sort_order INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      INSERT INTO entries_new (
        id, plan_id, category_id, account_id, name, amount_cents, kind, frequency,
        due_day, due_month, ${dueYearInsert} comment, end_date, final_amount_cents, archived_at, sort_order,
        created_at, updated_at
      )
      SELECT
        id, plan_id, category_id, account_id, name, amount_cents, kind, frequency,
        due_day, due_month, ${dueYearSelect} comment, end_date, final_amount_cents, ${archivedSelect} sort_order,
        created_at, updated_at
      FROM entries;

      DROP TABLE entries;
      ALTER TABLE entries_new RENAME TO entries;
      CREATE INDEX IF NOT EXISTS idx_entries_plan ON entries(plan_id, category_id, sort_order);
    `);
    });
    tx();
  } finally {
    db.pragma('foreign_keys = ON');
  }
}
