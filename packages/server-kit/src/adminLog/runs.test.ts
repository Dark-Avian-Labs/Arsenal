import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { openMemorySqlite, type SqliteDatabase } from '../db/sqlite.ts';
import { createAdminLogBus } from './bus.ts';
import {
  AdminRunAlreadyActiveError,
  AdminRunLeaseLostError,
  finishAdminRun,
  queryAdminRuns,
  renewAdminRun,
  startAdminRun,
} from './runs.ts';
import { ensureAdminLogSchema } from './schema.ts';
import type { AdminLogUpdate } from './types.ts';

const MIN = 60 * 1000;

describe('admin runs', () => {
  let db: SqliteDatabase;
  let nowMs: number;
  const now = () => new Date(nowMs);

  beforeEach(() => {
    db = openMemorySqlite();
    ensureAdminLogSchema(db);
    nowMs = Date.parse('2026-12-01T12:00:00.000Z');
  });
  afterEach(() => {
    db.close();
  });

  it('refuses a second live run of the same kind but allows other kinds and apps', () => {
    const first = startAdminRun(db, { appId: 'codex', kind: 'wor-sync', actorUserId: 'user_1' }, { now });
    expect(first.run.status).toBe('running');
    expect(first.run.actorHash).toHaveLength(64);

    nowMs += 5 * MIN;
    let caught: unknown;
    try {
      startAdminRun(db, { appId: 'codex', kind: 'wor-sync' }, { now });
    } catch (error) {
      caught = error;
    }
    expect(caught).toBeInstanceOf(AdminRunAlreadyActiveError);
    expect((caught as AdminRunAlreadyActiveError).activeRun.id).toBe(first.run.id);

    expect(startAdminRun(db, { appId: 'codex', kind: 'epic7-sync' }, { now }).run.status).toBe('running');
    expect(startAdminRun(db, { appId: 'armory', kind: 'wor-sync' }, { now }).run.status).toBe('running');
  });

  it('a heartbeat keeps the lease; a stale run is failed and taken over', () => {
    const bus = createAdminLogBus();
    const seen: AdminLogUpdate[] = [];
    bus.subscribe((update) => seen.push(update));
    const first = startAdminRun(db, { appId: 'codex', kind: 'sync' }, { now, bus });

    nowMs += 14 * MIN;
    expect(renewAdminRun(db, first.run.id, first.lockToken, { now })).toBe(true);
    nowMs += 14 * MIN;
    expect(() => startAdminRun(db, { appId: 'codex', kind: 'sync' }, { now })).toThrow(AdminRunAlreadyActiveError);

    nowMs += 2 * MIN;
    const second = startAdminRun(db, { appId: 'codex', kind: 'sync' }, { now, bus });
    expect(second.takenOver).toMatchObject({ id: first.run.id, status: 'failed' });
    expect(second.takenOver?.error).toContain('taken over');

    // The old owner has lost its lease and cannot renew or finish.
    expect(renewAdminRun(db, first.run.id, first.lockToken, { now })).toBe(false);
    expect(() =>
      finishAdminRun(db, first.run.id, { status: 'succeeded', lockToken: first.lockToken }, { now }),
    ).toThrow(AdminRunLeaseLostError);

    expect(seen.map((u) => (u.type === 'run' ? [u.run.id, u.run.status] : null))).toEqual([
      [first.run.id, 'running'],
      [first.run.id, 'failed'],
      [second.run.id, 'running'],
    ]);
  });

  it('honours a custom stale timeout', () => {
    startAdminRun(db, { appId: 'a', kind: 'k' }, { now, staleAfterMs: MIN });
    nowMs += 2 * MIN;
    expect(startAdminRun(db, { appId: 'a', kind: 'k' }, { now, staleAfterMs: MIN }).takenOver).not.toBeNull();
  });

  it('finishes with status, summary and error, frees the kind, and refuses a second finish', () => {
    const lease = startAdminRun(db, { appId: 'codex', kind: 'sync' }, { now });
    expect(() => finishAdminRun(db, lease.run.id, { status: 'succeeded', lockToken: 'wrong-token' }, { now })).toThrow(
      AdminRunLeaseLostError,
    );

    nowMs += MIN;
    const done = finishAdminRun(
      db,
      lease.run.id,
      { status: 'failed', summary: { imported: 3 }, error: '  boom  ', lockToken: lease.lockToken },
      { now },
    );
    expect(done).toMatchObject({
      status: 'failed',
      summary: { imported: 3 },
      error: 'boom',
      finishedAt: new Date(nowMs).toISOString(),
    });
    expect(db.prepare('SELECT lock_token FROM admin_runs WHERE id = ?').get(lease.run.id)).toEqual({
      lock_token: null,
    });
    expect(() => finishAdminRun(db, lease.run.id, { status: 'succeeded' }, { now })).toThrow(AdminRunLeaseLostError);
    expect(startAdminRun(db, { appId: 'codex', kind: 'sync' }, { now }).takenOver).toBeNull();
  });

  it('queries runs newest first with filters and a cursor', () => {
    for (let i = 0; i < 5; i++) {
      const lease = startAdminRun(db, { appId: 'codex', kind: i % 2 ? 'a' : 'b' }, { now });
      finishAdminRun(db, lease.run.id, { status: i === 4 ? 'failed' : 'succeeded' }, { now });
      nowMs += MIN;
    }
    const p1 = queryAdminRuns(db, { limit: 3 });
    expect(p1.items.map((r) => r.id)).toEqual([5, 4, 3]);
    const p2 = queryAdminRuns(db, { limit: 3, cursor: p1.nextCursor });
    expect(p2.items.map((r) => r.id)).toEqual([2, 1]);
    expect(p2.nextCursor).toBeNull();
    expect(queryAdminRuns(db, { kind: 'a' }).items.map((r) => r.id)).toEqual([4, 2]);
    expect(queryAdminRuns(db, { status: 'failed' }).items.map((r) => r.id)).toEqual([5]);
  });
});
