import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { openMemorySqlite, type SqliteDatabase } from '../db/sqlite.ts';
import { pruneAdminLogs } from './prune.ts';
import { ensureAdminLogSchema } from './schema.ts';

const DAY = 24 * 60 * 60 * 1000;
const NOW = Date.parse('2026-12-01T00:00:00.000Z');
const daysAgo = (days: number) => new Date(NOW - days * DAY).toISOString();

describe('pruneAdminLogs', () => {
  let db: SqliteDatabase;
  beforeEach(() => {
    db = openMemorySqlite();
    ensureAdminLogSchema(db);
  });
  afterEach(() => {
    db.close();
  });

  function addEvent(summary: string, level: string, ageDays: number, appId = 'codex') {
    db.prepare(
      "INSERT INTO admin_events (ts, app_id, category, action, level, summary) VALUES (?, ?, 'ops', 'x', ?, ?)",
    ).run(daysAgo(ageDays), appId, level, summary);
  }

  function addRun(kind: string, status: string, ageDays: number, appId = 'codex') {
    db.prepare('INSERT INTO admin_runs (app_id, kind, status, started_at) VALUES (?, ?, ?, ?)').run(
      appId,
      kind,
      status,
      daysAgo(ageDays),
    );
  }

  it('drops info after 30 days and warn/error after 90 days', () => {
    addEvent('info-29', 'info', 29);
    addEvent('info-31', 'info', 31);
    addEvent('warn-89', 'warn', 89);
    addEvent('warn-91', 'warn', 91);
    addEvent('error-89', 'error', 89);
    addEvent('error-91', 'error', 91);

    const result = pruneAdminLogs(db, { now: () => new Date(NOW) });
    expect(result.eventsDeleted).toBe(3);
    const left = (
      db.prepare('SELECT summary FROM admin_events ORDER BY summary').all() as Array<{
        summary: string;
      }>
    ).map((r) => r.summary);
    expect(left).toEqual(['error-89', 'info-29', 'warn-89']);
  });

  it('keeps the newest 50 runs per kind plus failed runs from the last 90 days', () => {
    // 60 succeeded "sync" runs, one per day: the oldest 10 go.
    for (let i = 0; i < 60; i++) addRun('sync', 'succeeded', i);
    // Older failures: inside 90 days survive, beyond 90 days go.
    addRun('sync', 'failed', 80);
    addRun('sync', 'failed', 95);
    // A stuck running run is never pruned, even far down the list.
    addRun('sync', 'running', 200);
    // Another kind under the cap is untouched.
    for (let i = 0; i < 5; i++) addRun('import', 'succeeded', 300 + i);

    const result = pruneAdminLogs(db, { now: () => new Date(NOW) });
    expect(result.runsDeleted).toBe(11);

    const counts = db
      .prepare('SELECT kind, status, COUNT(*) AS n FROM admin_runs GROUP BY kind, status ORDER BY kind, status')
      .all();
    expect(counts).toEqual([
      { kind: 'import', status: 'succeeded', n: 5 },
      { kind: 'sync', status: 'failed', n: 1 },
      { kind: 'sync', status: 'running', n: 1 },
      { kind: 'sync', status: 'succeeded', n: 50 },
    ]);
    expect(
      db.prepare("SELECT MAX(started_at) AS oldest FROM admin_runs WHERE kind = 'sync' AND status = 'failed'").get(),
    ).toEqual({ oldest: daysAgo(80) });
  });

  it('can be scoped to one app', () => {
    addEvent('codex-old', 'info', 40, 'codex');
    addEvent('armory-old', 'info', 40, 'armory');
    expect(pruneAdminLogs(db, { appId: 'codex', now: () => new Date(NOW) }).eventsDeleted).toBe(1);
    expect(db.prepare('SELECT summary FROM admin_events').all()).toEqual([{ summary: 'armory-old' }]);
  });
});
