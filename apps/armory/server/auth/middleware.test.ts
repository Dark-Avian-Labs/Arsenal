import { stubClerkTestEnv, testRouteApp, withTestAuth } from '@dark-avian-labs/server-kit/testing';
import { Router } from 'express';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { getClerkAuthState, requireArmoryAdmin } from './middleware.ts';

// The shared auth state matrix lives in packages/server-kit/src/auth/middleware.test.ts.
// This file covers what Armory adds: its own game id and its admin error message.
const auth = withTestAuth();

function createTestApp() {
  const router = Router();
  router.get('/state', (req, res) => {
    res.json(getClerkAuthState(req));
  });
  router.get('/admin', requireArmoryAdmin, (_req, res) => {
    res.json({ ok: true });
  });
  return testRouteApp({ auth, routes: { '/': router } });
}

describe('Armory auth middleware', () => {
  beforeEach(() => {
    stubClerkTestEnv();
    auth.signOut();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('maps only the armory app role to isArmoryAdmin', async () => {
    const app = createTestApp();
    auth.asAdmin('armory', 'user_1');
    expect((await request(app).get('/state')).body).toEqual({
      authenticated: true,
      userId: 'user_1',
      isArmoryAdmin: true,
    });

    auth.asAdmin('codex', 'user_1');
    expect((await request(app).get('/state')).body.isArmoryAdmin).toBe(false);
  });

  it('enforces 401 signed out, 403 non-admin, and passes armory admins in requireArmoryAdmin', async () => {
    const app = createTestApp();
    expect((await request(app).get('/admin')).status).toBe(401);

    auth.asUser('user_1', 'armory');
    const forbidden = await request(app).get('/admin');
    expect(forbidden.status).toBe(403);
    expect(forbidden.body).toEqual({ error: 'Game admin access required' });

    auth.asAdmin('armory', 'user_1');
    expect((await request(app).get('/admin')).status).toBe(200);
  });
});
