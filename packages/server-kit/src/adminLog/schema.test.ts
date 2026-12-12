import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { openMemorySqlite, type SqliteDatabase } from '../db/sqlite.ts';
import { ensureAdminLogSchema } from './schema.ts';

describe('ensureAdminLogSchema', () => {
  let db: SqliteDatabase;
  beforeEach(() => {
    db = openMemorySqlite();
  });
  afterEach(() => {
    db.close();
  });

  it('creates both tables and their indexes, and is safe to run again with data present', () => {
    ensureAdminLogSchema(db);
    db.prepare(
      "INSERT INTO admin_events (ts, app_id, category, action, level, summary) VALUES ('2026-01-01T00:00:00.000Z', 'codex', 'ops', 'x', 'info', 'kept')",
    ).run();
    ensureAdminLogSchema(db);

    const tables = (
      db
        .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name LIKE 'admin_%' ORDER BY name")
        .all() as Array<{ name: string }>
    ).map((row) => row.name);
    expect(tables).toEqual(['admin_events', 'admin_runs']);

    const indexes = (
      db
        .prepare("SELECT name FROM sqlite_master WHERE type = 'index' AND name LIKE 'idx_admin_%' ORDER BY name")
        .all() as Array<{ name: string }>
    ).map((row) => row.name);
    expect(indexes).toEqual([
      'idx_admin_events_category',
      'idx_admin_events_dedupe',
      'idx_admin_events_level',
      'idx_admin_events_run',
      'idx_admin_events_ts',
      'idx_admin_runs_kind',
      'idx_admin_runs_one_running',
      'idx_admin_runs_started',
      'idx_admin_runs_status',
    ]);
    expect(db.prepare('SELECT summary, count FROM admin_events').all()).toEqual([{ summary: 'kept', count: 1 }]);
  });

  it('lets the database itself refuse a second running run of the same kind', () => {
    ensureAdminLogSchema(db);
    const insert = db.prepare(
      "INSERT INTO admin_runs (app_id, kind, status, started_at) VALUES ('codex', 'sync', ?, '2026-01-01T00:00:00.000Z')",
    );
    insert.run('running');
    insert.run('succeeded');
    expect(() => insert.run('running')).toThrow();
  });
});
