import type { SqliteDatabase } from '@dark-avian-labs/server-kit';
import {
  memorySqliteApp,
  stubClerkTestEnv,
  withTestAuth,
  type MemorySqliteApp,
} from '@dark-avian-labs/server-kit/testing';
import express from 'express';
import request from 'supertest';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { createSchema as createEpic7Schema } from '../games/epic7/db/schema.ts';
import { describeWithSqlite } from '../testing/describeWithSqlite.ts';

const { dbState, getTestDb } = vi.hoisted(() => {
  const state = { db: null as SqliteDatabase | null };
  return {
    dbState: state,
    getTestDb: () => {
      if (!state.db) throw new Error('Test DB not initialized');
      return state.db;
    },
  };
});

vi.mock('../epic7DbState.ts', () => ({
  isEpic7DbAvailable: () => true,
  ensureEpic7DbAvailable: () => true,
}));

vi.mock('../games/epic7/index.ts', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../games/epic7/index.ts')>()),
  getEpic7Db: getTestDb,
}));

vi.mock('../games/warframe/index.ts', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../games/warframe/index.ts')>()),
  getWarframeDb: getTestDb,
}));

import { codexAdminLog } from '../adminLog.ts';
import { requireCodexAdmin } from '../core.ts';
import { epic7ApiRouter } from './epic7Api.ts';

const auth = withTestAuth();
let harness: MemorySqliteApp;

describeWithSqlite('Codex admin log', () => {
  beforeEach(() => {
    stubClerkTestEnv();
    auth.signOut();
    harness = memorySqliteApp({
      auth,
      routes: {
        '/api/admin/logs': express.Router().use(requireCodexAdmin, codexAdminLog.router()),
        '/api/epic7': epic7ApiRouter,
      },
      schema: createEpic7Schema,
    });
    dbState.db = harness.db;
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    harness.close();
    dbState.db = null;
  });

  it('gates /api/admin/logs to Codex admins', async () => {
    await request(harness.app).get('/api/admin/logs').set('Accept', 'application/json').expect(401);
    auth.asUser('user_b', 'codex');
    await request(harness.app).get('/api/admin/logs').set('Accept', 'application/json').expect(403);
    auth.asAdmin('codex');
    const res = await request(harness.app).get('/api/admin/logs').expect(200);
    expect(res.body).toEqual({ items: [], nextCursor: null });
  });

  it('records Epic7 base hero create and delete as admin changes', async () => {
    auth.asAdmin('codex', 'user_codex_admin');
    const created = await request(harness.app)
      .post('/api/epic7/admin/base/heroes')
      .send({ name: 'Log Test Hero', class: 'knight', element: 'fire', star_rating: 5 })
      .expect(200);
    const heroId = created.body.hero_id as number;
    await request(harness.app).delete(`/api/epic7/admin/base/heroes/${heroId}`).expect(200);

    const res = await request(harness.app).get('/api/admin/logs?category=admin_change').expect(200);
    const actions = res.body.items.map((e: { action: string }) => e.action);
    expect(actions).toEqual(['epic7.base_hero.delete', 'epic7.base_hero.create']);
    expect(res.body.items[1]).toMatchObject({
      appId: 'codex',
      target: `epic7.base_hero:${heroId}`,
    });
    expect(JSON.stringify(res.body)).not.toContain('user_codex_admin');
  });
});
