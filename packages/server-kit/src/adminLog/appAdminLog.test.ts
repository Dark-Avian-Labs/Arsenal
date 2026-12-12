import express from 'express';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { openMemorySqlite, type SqliteDatabase } from '../db/sqlite.ts';
import { hashActor } from './actor.ts';
import { createAppAdminLog } from './appAdminLog.ts';

describe('createAppAdminLog', () => {
  let db: SqliteDatabase;

  beforeEach(() => {
    db = openMemorySqlite();
  });

  afterEach(() => {
    db.close();
  });

  it('creates the schema lazily and records hashed actors only', () => {
    const adminLog = createAppAdminLog({ appId: 'codex', getDb: () => db });
    const event = adminLog.record({
      category: 'admin_change',
      action: 'epic7.base_hero.create',
      actorUserId: 'user_raw_id',
      summary: 'Added hero',
    });
    expect(event?.actorHash).toBe(hashActor('user_raw_id'));
    const raw = JSON.stringify(db.prepare('SELECT * FROM admin_events').all());
    expect(raw).not.toContain('user_raw_id');
  });

  it('never throws when the database is unavailable', () => {
    const adminLog = createAppAdminLog({
      appId: 'codex',
      getDb: () => {
        throw new Error('db down');
      },
    });
    expect(adminLog.record({ category: 'ops', action: 'x', summary: 'y' })).toBeNull();
    expect(adminLog.run({ kind: 'sync' }, () => 42)).toBe(42);
  });

  it('records succeeded and failed runs with persisted milestones only', () => {
    const adminLog = createAppAdminLog({ appId: 'armory', getDb: () => db });
    const result = adminLog.run({ kind: 'catalog.boot_sync', staleAfterMs: 0 }, (runLog) => {
      runLog.progress('row-level noise');
      runLog.warn('one image failed');
      return { tables: 3 };
    });
    expect(result).toEqual({ tables: 3 });
    expect(() =>
      adminLog.run({ kind: 'catalog.boot_sync', staleAfterMs: 0 }, () => {
        throw new Error('source missing');
      }),
    ).toThrow('source missing');

    const runs = db.prepare('SELECT status, summary_json, error_text FROM admin_runs ORDER BY id').all() as {
      status: string;
      summary_json: string | null;
      error_text: string | null;
    }[];
    expect(runs.map((r) => r.status)).toEqual(['succeeded', 'failed']);
    expect(JSON.parse(runs[0]!.summary_json!)).toEqual({ tables: 3 });
    expect(runs[1]!.error_text).toBe('source missing');

    const summaries = (db.prepare('SELECT summary FROM admin_events ORDER BY id').all() as { summary: string }[]).map(
      (e) => e.summary,
    );
    expect(summaries).toEqual(['one image failed', 'source missing']);
  });

  it('serves only its own app through the router', async () => {
    const codex = createAppAdminLog({ appId: 'codex', getDb: () => db });
    const armory = createAppAdminLog({ appId: 'armory', getDb: () => db });
    codex.record({ category: 'ops', action: 'codex.thing', summary: 'codex' });
    armory.record({ category: 'ops', action: 'armory.thing', summary: 'armory' });
    const app = express();
    app.use('/api/admin/logs', codex.router());
    const res = await request(app).get('/api/admin/logs').expect(200);
    expect(res.body.items.map((e: { action: string }) => e.action)).toEqual(['codex.thing']);
  });

  it('prunes old info events for its app', () => {
    const adminLog = createAppAdminLog({ appId: 'codex', getDb: () => db });
    adminLog.ensureSchema();
    db.prepare(
      `INSERT INTO admin_events (ts, app_id, category, action, level, summary)
       VALUES ('2000-01-01T00:00:00.000Z', 'codex', 'ops', 'old', 'info', 'old')`,
    ).run();
    expect(adminLog.prune()).toEqual({ eventsDeleted: 1, runsDeleted: 0 });
  });
});
