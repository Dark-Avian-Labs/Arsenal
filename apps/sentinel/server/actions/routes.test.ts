import { stubClerkTestEnv, testRouteApp, withTestAuth } from '@dark-avian-labs/server-kit/testing';
import type { Express } from 'express';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { upsertRun } from './writer.ts';

const auth = withTestAuth();
const ROUTES = ['/api/actions/runs', '/api/actions/summary', '/api/actions/series', '/api/actions/sync'];

let actionsDb: typeof import('./db.ts');
let app: Express;

// Sentinel runs vitest with isolate: false; load fresh copies so the router and the test share one
// in-memory actions DB (db.ts opens ':memory:' under NODE_ENV=test).
beforeAll(async () => {
  vi.resetModules();
  actionsDb = await import('./db.ts');
  const { actionsRouter } = await import('./routes.ts');
  app = testRouteApp({ auth, routes: { '/api/actions': actionsRouter }, locals: { appId: 'sentinel' } });
});

afterAll(() => {
  vi.resetModules();
});

describe('Sentinel actions routes requireAdmin gate', () => {
  beforeEach(() => {
    stubClerkTestEnv();
    auth.signOut();
    const now = Date.now();
    upsertRun(actionsDb.getActionsDb(), {
      owner: 'org',
      repo: 'Arsenal',
      runId: 1,
      workflowId: 'ci.yml',
      title: 'CI',
      status: 'success',
      event: 'push',
      ref: 'main',
      commitSha: null,
      runNumber: 1,
      htmlUrl: 'https://example.test/runs/1',
      startedAt: now - 60_000,
      stoppedAt: now,
      durationMs: 60_000,
      createdAt: now - 60_000,
      updatedAt: now,
    });
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    actionsDb.closeActionsDb();
  });

  it('returns 401 for every route when signed out', async () => {
    for (const path of ROUTES) {
      const res = await request(app).get(path);
      expect(res.status).toBe(401);
      expect(res.body).toEqual({ error: 'Unauthorized' });
    }
  });

  it('returns 401 when Clerk is not configured, even with a session', async () => {
    vi.unstubAllEnvs();
    vi.stubEnv('VITE_CLERK_PUBLISHABLE_KEY', '');
    vi.stubEnv('CLERK_SECRET_KEY', '');
    auth.asAdmin('sentinel');
    const res = await request(app).get('/api/actions/runs');
    expect(res.status).toBe(401);
  });

  it('returns 403 for a signed-in non-admin, a user without app metadata, and an admin of another app', async () => {
    for (const signIn of [
      () => auth.asUser('user_a', 'sentinel'),
      () => auth.asUser('user_a'),
      () => auth.asAdmin('codex', 'user_a'),
    ]) {
      signIn();
      for (const path of ROUTES) {
        const res = await request(app).get(path);
        expect(res.status).toBe(403);
        expect(res.body).toEqual({ error: 'Admin access required' });
      }
    }
  });

  it('serves run data to a Sentinel admin and validates the range', async () => {
    auth.asAdmin('sentinel');
    const listed = await request(app).get('/api/actions/runs?range=24h');
    expect(listed.status).toBe(200);
    expect(listed.body.range).toBe('24h');
    expect(listed.body.runs).toEqual([expect.objectContaining({ owner: 'org', repo: 'Arsenal', status: 'success' })]);

    const summary = await request(app).get('/api/actions/summary');
    expect(summary.status).toBe(200);
    expect(summary.body.range).toBe('24h');

    const sync = await request(app).get('/api/actions/sync');
    expect(sync.status).toBe(200);
    expect(sync.body).toMatchObject({ bootstrapped: false, repos: [] });

    for (const path of ['/api/actions/runs', '/api/actions/summary', '/api/actions/series']) {
      const bad = await request(app).get(path + '?range=forever');
      expect(bad.status).toBe(400);
      expect(bad.body).toEqual({ error: 'invalid range', code: 'invalid_range' });
    }
  });
});
