import type { SqliteDatabase } from '../db/sqlite.ts';

/**
 * Creates admin_events and admin_runs in an app database. Idempotent and independent of
 * the app's user_version migrations, so it is safe to call on every boot.
 *
 * Category, level, and status are validated in code, not with CHECK constraints, so a
 * later category does not need a table rebuild.
 */
export function ensureAdminLogSchema(db: SqliteDatabase): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS admin_events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      ts TEXT NOT NULL,
      app_id TEXT NOT NULL,
      category TEXT NOT NULL,
      action TEXT NOT NULL,
      level TEXT NOT NULL,
      actor_hash TEXT,
      target TEXT,
      summary TEXT NOT NULL,
      details_json TEXT,
      run_id INTEGER,
      dedupe_key TEXT,
      count INTEGER NOT NULL DEFAULT 1
    );
    CREATE INDEX IF NOT EXISTS idx_admin_events_ts ON admin_events(ts, id);
    CREATE INDEX IF NOT EXISTS idx_admin_events_category ON admin_events(category, ts);
    CREATE INDEX IF NOT EXISTS idx_admin_events_level ON admin_events(level, ts);
    CREATE INDEX IF NOT EXISTS idx_admin_events_dedupe
      ON admin_events(app_id, dedupe_key, ts) WHERE dedupe_key IS NOT NULL;
    CREATE INDEX IF NOT EXISTS idx_admin_events_run ON admin_events(run_id) WHERE run_id IS NOT NULL;

    CREATE TABLE IF NOT EXISTS admin_runs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      app_id TEXT NOT NULL,
      kind TEXT NOT NULL,
      status TEXT NOT NULL,
      actor_hash TEXT,
      started_at TEXT NOT NULL,
      finished_at TEXT,
      heartbeat_at TEXT,
      summary_json TEXT,
      error_text TEXT,
      lock_token TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_admin_runs_kind ON admin_runs(kind, started_at);
    CREATE INDEX IF NOT EXISTS idx_admin_runs_status ON admin_runs(status, started_at);
    CREATE INDEX IF NOT EXISTS idx_admin_runs_started ON admin_runs(started_at, id);
    CREATE UNIQUE INDEX IF NOT EXISTS idx_admin_runs_one_running
      ON admin_runs(app_id, kind) WHERE status = 'running';
  `);
}
