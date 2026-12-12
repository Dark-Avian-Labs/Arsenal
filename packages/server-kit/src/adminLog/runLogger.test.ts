import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { openMemorySqlite, type SqliteDatabase } from '../db/sqlite.ts';
import { createAdminLogBus } from './bus.ts';
import { queryAdminEvents } from './events.ts';
import { createRunLogger } from './runLogger.ts';
import { startAdminRun } from './runs.ts';
import { ensureAdminLogSchema } from './schema.ts';
import type { AdminLogUpdate, RunLogLine } from './types.ts';

describe('createRunLogger', () => {
  let db: SqliteDatabase;
  beforeEach(() => {
    db = openMemorySqlite();
    ensureAdminLogSchema(db);
  });
  afterEach(() => {
    db.close();
  });

  it('keeps at most 500 progress lines in memory and writes none of them to the database', () => {
    const { run } = startAdminRun(db, { appId: 'codex', kind: 'wor-sync' });
    const logger = createRunLogger(db, run.id);
    for (let i = 0; i < 520; i++) logger.progress('line ' + i);

    const lines = logger.lines();
    expect(lines).toHaveLength(500);
    expect(lines[0]?.message).toBe('line 20');
    expect(lines.at(-1)?.message).toBe('line 519');
    expect(db.prepare('SELECT COUNT(*) AS n FROM admin_events').get()).toEqual({ n: 0 });
  });

  it('persists milestones, warnings and errors linked to the run and streams every line', () => {
    const { run } = startAdminRun(db, { appId: 'codex', kind: 'wor-sync', actorUserId: 'user_9' });
    const bus = createAdminLogBus();
    const busUpdates: AdminLogUpdate[] = [];
    bus.subscribe((update) => busUpdates.push(update));
    const logger = createRunLogger(db, run.id, { category: 'import', bus, maxLines: 3 });
    const streamed: RunLogLine[] = [];
    const unsubscribe = logger.subscribe((line) => streamed.push(line));

    logger.progress('fetching');
    logger.milestone('fetched 10 heroes', { heroes: 10 });
    logger.warn('2 heroes skipped');
    unsubscribe();
    logger.error('write failed');

    const events = queryAdminEvents(db, { runId: run.id }).items;
    expect(events.map((e) => [e.level, e.summary, e.category, e.action])).toEqual([
      ['error', 'write failed', 'import', 'wor-sync'],
      ['warn', '2 heroes skipped', 'import', 'wor-sync'],
      ['info', 'fetched 10 heroes', 'import', 'wor-sync'],
    ]);
    expect(events.every((e) => e.actorHash === run.actorHash && e.appId === 'codex')).toBe(true);
    expect(streamed.map((l) => l.level)).toEqual(['progress', 'info', 'warn']);
    expect(logger.lines().map((l) => l.message)).toEqual(['fetched 10 heroes', '2 heroes skipped', 'write failed']);
    expect(busUpdates.filter((u) => u.type === 'line')).toHaveLength(4);
    expect(busUpdates.filter((u) => u.type === 'event')).toHaveLength(3);
  });

  it('refuses an unknown run', () => {
    expect(() => createRunLogger(db, 404)).toThrow('does not exist');
  });
});
