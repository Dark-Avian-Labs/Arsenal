import express from 'express';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { openMemorySqlite, type SqliteDatabase } from '../db/sqlite.ts';
import { withServer } from '../testing/index.ts';
import { createAdminLogBus, type AdminLogBus } from './bus.ts';
import { recordAdminEvent } from './events.ts';
import { createAdminLogsRouter } from './router.ts';
import { finishAdminRun, startAdminRun } from './runs.ts';
import { ensureAdminLogSchema } from './schema.ts';

const MIN = 60 * 1000;

describe('createAdminLogsRouter', () => {
  let db: SqliteDatabase;
  let bus: AdminLogBus;
  let app: express.Express;

  beforeEach(() => {
    db = openMemorySqlite();
    ensureAdminLogSchema(db);
    bus = createAdminLogBus();
    const base = Date.parse('2026-12-01T00:00:00.000Z');
    for (let i = 0; i < 5; i++) {
      recordAdminEvent(
        db,
        {
          appId: 'codex',
          category: i % 2 ? 'auth' : 'sync',
          action: 'a' + i,
          level: i === 4 ? 'warn' : 'info',
          summary: 'event ' + i,
        },
        { now: () => new Date(base + i * MIN) },
      );
    }
    recordAdminEvent(db, { appId: 'armory', category: 'sync', action: 'other-app', summary: 'x' });
    app = express();
    app.use('/api/admin/logs', createAdminLogsRouter({ getDb: () => db, appId: 'codex', bus, heartbeatMs: 50 }));
  });
  afterEach(() => {
    db.close();
  });

  it('pages events for its own app only and sends no-store', async () => {
    const first = await request(app).get('/api/admin/logs').query({ limit: 3 });
    expect(first.status).toBe(200);
    expect(first.headers['cache-control']).toBe('no-store');
    expect(first.body.items.map((e: { action: string }) => e.action)).toEqual(['a4', 'a3', 'a2']);

    const second = await request(app).get('/api/admin/logs').query({ limit: 3, cursor: first.body.nextCursor });
    expect(second.body.items.map((e: { action: string }) => e.action)).toEqual(['a1', 'a0']);
    expect(second.body.nextCursor).toBeNull();
  });

  it('filters by category, level and since', async () => {
    const auth = await request(app).get('/api/admin/logs').query({ category: 'auth' });
    expect(auth.body.items.map((e: { action: string }) => e.action)).toEqual(['a3', 'a1']);
    const warn = await request(app).get('/api/admin/logs').query({ level: 'warn' });
    expect(warn.body.items.map((e: { action: string }) => e.action)).toEqual(['a4']);
    const since = await request(app).get('/api/admin/logs').query({ since: '2026-12-01T00:03:00Z' });
    expect(since.body.items.map((e: { action: string }) => e.action)).toEqual(['a4', 'a3']);
  });

  it('answers 400 for bad filters and forged cursors', async () => {
    expect((await request(app).get('/api/admin/logs').query({ category: 'nope' })).status).toBe(400);
    expect((await request(app).get('/api/admin/logs').query({ limit: 0 })).status).toBe(400);
    expect((await request(app).get('/api/admin/logs').query({ since: 'yesterday-ish' })).status).toBe(400);
    expect((await request(app).get('/api/admin/logs').query({ cursor: 'garbage' })).status).toBe(400);
    expect((await request(app).get('/api/admin/logs/runs').query({ status: 'paused' })).status).toBe(400);
  });

  it('lists runs with a status filter', async () => {
    const a = startAdminRun(db, { appId: 'codex', kind: 'sync' });
    finishAdminRun(db, a.run.id, { status: 'failed', error: 'boom' });
    startAdminRun(db, { appId: 'codex', kind: 'sync' });
    startAdminRun(db, { appId: 'armory', kind: 'sync' });

    const all = await request(app).get('/api/admin/logs/runs');
    expect(all.status).toBe(200);
    expect(all.body.items).toHaveLength(2);
    const failed = await request(app).get('/api/admin/logs/runs').query({ status: 'failed' });
    expect(failed.body.items).toEqual([expect.objectContaining({ id: a.run.id, error: 'boom' })]);
  });

  it('streams updates for its app over SSE', async () => {
    await withServer(app, async (baseUrl) => {
      const controller = new AbortController();
      const res = await fetch(baseUrl + '/api/admin/logs/stream', { signal: controller.signal });
      expect(res.status).toBe(200);
      expect(res.headers.get('content-type')).toContain('text/event-stream');
      const reader = res.body!.getReader();
      const decoder = new TextDecoder();
      let text = '';
      const readUntil = async (needle: string) => {
        while (!text.includes(needle)) {
          const chunk = await reader.read();
          if (chunk.done) break;
          text += decoder.decode(chunk.value, { stream: true });
        }
      };

      await readUntil('event: ready');
      recordAdminEvent(db, { appId: 'armory', category: 'ops', action: 'hidden', summary: 'x' }, { bus });
      recordAdminEvent(db, { appId: 'codex', category: 'ops', action: 'visible', summary: 'y' }, { bus });
      await readUntil('"visible"');
      await readUntil(': ping');
      controller.abort();

      expect(text).toContain('event: event');
      expect(text).not.toContain('"hidden"');
    });
    await expect.poll(() => bus.listenerCount()).toBe(0);
  });

  it('answers 404 on /stream without a bus', async () => {
    const plain = express();
    plain.use('/logs', createAdminLogsRouter({ getDb: () => db }));
    expect((await request(plain).get('/logs/stream')).status).toBe(404);
  });
});
