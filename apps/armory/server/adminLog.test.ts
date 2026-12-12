import type { SqliteDatabase } from '@dark-avian-labs/server-kit';
import {
  memorySqliteApp,
  stubClerkTestEnv,
  withTestAuth,
  type MemorySqliteApp,
} from '@dark-avian-labs/server-kit/testing';
import express from 'express';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const dbState = vi.hoisted(() => ({ db: null as SqliteDatabase | null }));

vi.mock('./db/connection.ts', () => ({
  getCatalogDb: () => {
    if (!dbState.db) throw new Error('Test DB not initialized');
    return dbState.db;
  },
  getUserDb: () => {
    if (!dbState.db) throw new Error('Test DB not initialized');
    return dbState.db;
  },
}));

import { armoryAdminLog } from './adminLog.ts';
import { markArmoryUserDeleted } from './auth/armoryUsers.ts';
import { requireArmoryAdmin } from './auth/middleware.ts';
import { GAME_ID } from './gameId.ts';

const auth = withTestAuth();
let harness: MemorySqliteApp;

describe('Armory admin log', () => {
  beforeEach(() => {
    stubClerkTestEnv();
    auth.signOut();
    harness = memorySqliteApp({
      auth,
      routes: { '/api/admin/logs': express.Router().use(requireArmoryAdmin, armoryAdminLog.router()) },
    });
    dbState.db = harness.db;
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    harness.close();
    dbState.db = null;
  });

  it('gates /api/admin/logs to Armory admins', async () => {
    await request(harness.app).get('/api/admin/logs').expect(401);
    auth.asUser('user_b', GAME_ID);
    await request(harness.app).get('/api/admin/logs').expect(403);
    auth.asAdmin(GAME_ID);
    const res = await request(harness.app).get('/api/admin/logs').expect(200);
    expect(res.body).toEqual({ items: [], nextCursor: null });
  });

  it('records Clerk user deletions without the raw user id', async () => {
    markArmoryUserDeleted('user_deleted_raw');
    auth.asAdmin(GAME_ID);
    const res = await request(harness.app).get('/api/admin/logs?category=auth').expect(200);
    expect(res.body.items).toHaveLength(1);
    expect(res.body.items[0]).toMatchObject({ appId: 'armory', action: 'user.deleted' });
    expect(JSON.stringify(res.body)).not.toContain('user_deleted_raw');
  });
});
