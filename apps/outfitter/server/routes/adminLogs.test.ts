import type { SqliteDatabase } from '@dark-avian-labs/server-kit';
import {
  memorySqliteApp,
  stubClerkTestEnv,
  withTestAuth,
  type MemorySqliteApp,
} from '@dark-avian-labs/server-kit/testing';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const dbState = vi.hoisted(() => ({ db: null as SqliteDatabase | null }));

vi.mock('../db/appDb.ts', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../db/appDb.ts')>()),
  getAppDb: () => {
    if (!dbState.db) throw new Error('Test DB not initialized');
    return dbState.db;
  },
}));

import { outfitterAdminLog } from '../adminLog.ts';
import { adminRouter } from './accounts.ts';

const auth = withTestAuth();
let harness: MemorySqliteApp;

describe('Outfitter admin log', () => {
  beforeEach(() => {
    stubClerkTestEnv();
    auth.signOut();
    harness = memorySqliteApp({
      auth,
      routes: { '/api/admin': adminRouter },
      locals: { appId: 'outfitter' },
    });
    dbState.db = harness.db;
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    harness.close();
    dbState.db = null;
  });

  it('serves /api/admin/logs to Outfitter admins only', async () => {
    outfitterAdminLog.record({ category: 'sync', action: 'catalog.boot_sync', summary: 'synced' });
    await request(harness.app).get('/api/admin/logs').expect(401);
    auth.asUser('user_b', 'outfitter');
    await request(harness.app).get('/api/admin/logs').expect(403);
    auth.asAdmin('outfitter');
    const res = await request(harness.app).get('/api/admin/logs').expect(200);
    expect(res.body.items.map((e: { action: string }) => e.action)).toEqual(['catalog.boot_sync']);
  });
});
