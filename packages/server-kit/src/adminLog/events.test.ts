import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { openMemorySqlite, type SqliteDatabase } from '../db/sqlite.ts';
import { hashActor } from './actor.ts';
import { createAdminLogBus } from './bus.ts';
import { queryAdminEvents, recordAdminEvent } from './events.ts';
import { AdminLogCursorError } from './pagination.ts';
import { ensureAdminLogSchema } from './schema.ts';
import type { AdminLogUpdate } from './types.ts';

const MIN = 60 * 1000;

describe('recordAdminEvent', () => {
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

  it('stores the actor only as a hash and publishes the stored event', () => {
    const bus = createAdminLogBus();
    const seen: AdminLogUpdate[] = [];
    bus.subscribe((update) => seen.push(update));

    const { event, deduped } = recordAdminEvent(
      db,
      {
        appId: 'codex',
        category: 'admin_change',
        action: 'epic7.hero.update',
        actorUserId: 'user_2abcSECRET',
        target: 'hero:42',
        summary: 'Updated hero',
        details: { fields: ['rarity'] },
      },
      { now, bus },
    );

    expect(deduped).toBe(false);
    expect(event).toMatchObject({
      appId: 'codex',
      level: 'info',
      actorHash: hashActor('user_2abcSECRET'),
      target: 'hero:42',
      details: { fields: ['rarity'] },
      count: 1,
      ts: '2026-12-01T12:00:00.000Z',
    });
    expect(event.actorMasked).toMatch(/^\*{4}[0-9a-f]{4}$/);
    const raw = JSON.stringify(db.prepare('SELECT * FROM admin_events').all());
    expect(raw).not.toContain('user_2abcSECRET');
    expect(seen).toEqual([{ type: 'event', event }]);
  });

  it('collapses repeats inside the 10-minute window, keeps the worst level, and starts a new row after it', () => {
    const input = {
      appId: 'codex',
      category: 'security' as const,
      action: 'auth.denied',
      summary: 'Denied',
      dedupeKey: 'denied:/api/admin',
    };
    const first = recordAdminEvent(db, input, { now }).event;
    nowMs += 9 * MIN;
    const second = recordAdminEvent(db, { ...input, level: 'warn', summary: 'Denied again' }, { now });
    nowMs += 1 * MIN;
    const third = recordAdminEvent(db, input, { now });

    expect(second.deduped).toBe(true);
    expect(third.deduped).toBe(true);
    expect(third.event).toMatchObject({
      id: first.id,
      count: 3,
      level: 'warn',
      ts: new Date(nowMs).toISOString(),
    });

    // Same key for another app never merges.
    expect(recordAdminEvent(db, { ...input, appId: 'armory' }, { now }).deduped).toBe(false);

    nowMs += 10 * MIN + 1;
    const fresh = recordAdminEvent(db, input, { now });
    expect(fresh.deduped).toBe(false);
    expect(fresh.event.id).not.toBe(first.id);
    expect(fresh.event.count).toBe(1);
    expect(db.prepare('SELECT COUNT(*) AS n FROM admin_events').get()).toEqual({ n: 3 });
  });

  it('honours a custom dedupe window', () => {
    const input = { appId: 'a', category: 'ops' as const, action: 'x', summary: 's', dedupeKey: 'k' };
    recordAdminEvent(db, input, { now, dedupeWindowMs: MIN });
    nowMs += 2 * MIN;
    expect(recordAdminEvent(db, input, { now, dedupeWindowMs: MIN }).deduped).toBe(false);
  });

  it('rejects unknown categories and levels and replaces oversized details with a marker', () => {
    expect(() => recordAdminEvent(db, { appId: 'a', category: 'nope' as never, action: 'x', summary: 's' })).toThrow(
      TypeError,
    );
    expect(() =>
      recordAdminEvent(db, { appId: 'a', category: 'ops', level: 'debug' as never, action: 'x', summary: 's' }),
    ).toThrow(TypeError);
    const { event } = recordAdminEvent(db, {
      appId: 'a',
      category: 'ops',
      action: 'x',
      summary: '',
      details: { blob: 'x'.repeat(20_000) },
    });
    expect(event.summary).toBe('x');
    expect(event.details).toMatchObject({ truncated: true });
  });
});

describe('queryAdminEvents', () => {
  let db: SqliteDatabase;
  beforeEach(() => {
    db = openMemorySqlite();
    ensureAdminLogSchema(db);
    const base = Date.parse('2026-12-01T00:00:00.000Z');
    for (let i = 0; i < 7; i++) {
      recordAdminEvent(
        db,
        {
          appId: i === 6 ? 'armory' : 'codex',
          category: i % 2 === 0 ? 'sync' : 'auth',
          action: 'a' + i,
          level: i === 3 ? 'error' : 'info',
          summary: 'event ' + i,
          runId: i < 2 ? 99 : null,
        },
        { now: () => new Date(base + i * MIN) },
      );
    }
  });
  afterEach(() => {
    db.close();
  });

  it('pages newest first with a cursor until the end', () => {
    const p1 = queryAdminEvents(db, { appId: 'codex', limit: 4 });
    expect(p1.items.map((e) => e.action)).toEqual(['a5', 'a4', 'a3', 'a2']);
    expect(p1.nextCursor).not.toBeNull();
    const p2 = queryAdminEvents(db, { appId: 'codex', limit: 4, cursor: p1.nextCursor });
    expect(p2.items.map((e) => e.action)).toEqual(['a1', 'a0']);
    expect(p2.nextCursor).toBeNull();
    expect(queryAdminEvents(db, { appId: 'codex', limit: 2, offset: 4 }).items.map((e) => e.action)).toEqual([
      'a1',
      'a0',
    ]);
  });

  it('filters by category, level, run and time range', () => {
    expect(queryAdminEvents(db, { category: 'auth' }).items.map((e) => e.action)).toEqual(['a5', 'a3', 'a1']);
    expect(queryAdminEvents(db, { level: 'error' }).items.map((e) => e.action)).toEqual(['a3']);
    expect(queryAdminEvents(db, { runId: 99 }).items.map((e) => e.action)).toEqual(['a1', 'a0']);
    expect(
      queryAdminEvents(db, { since: '2026-12-01T00:02:00.000Z', until: '2026-12-01T00:04:00.000Z' }).items.map(
        (e) => e.action,
      ),
    ).toEqual(['a3', 'a2']);
  });

  it('rejects a forged cursor', () => {
    expect(() => queryAdminEvents(db, { cursor: 'not-a-cursor' })).toThrow(AdminLogCursorError);
  });
});
