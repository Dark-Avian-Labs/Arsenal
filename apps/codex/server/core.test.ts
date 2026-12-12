import { stubClerkTestEnv, testRouteApp, withTestAuth } from '@dark-avian-labs/server-kit/testing';
import { Router } from 'express';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { getClerkAuthState, getCodexAppId, requireCodexAdmin } from './core.ts';

const auth = withTestAuth();

function createTestApp() {
  const router = Router();
  router.get('/state', (req, res) => {
    res.json(getClerkAuthState(req));
  });
  router.get('/admin', requireCodexAdmin, (_req, res) => {
    res.json({ ok: true });
  });
  return testRouteApp({ auth, routes: { '/': router } });
}

describe('getCodexAppId', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('defaults to codex, normalizes case, and ignores encrypted values', () => {
    vi.stubEnv('APP_ID', '');
    expect(getCodexAppId()).toBe('codex');

    vi.stubEnv('APP_ID', 'Codex');
    expect(getCodexAppId()).toBe('codex');

    vi.stubEnv('APP_ID', 'encrypted:bkmgizxogipnovixrybd5kaf7cktxstv75e3nn7xbdj');
    expect(getCodexAppId()).toBe('codex');
  });
});

// The shared auth state matrix lives in packages/server-kit/src/auth/middleware.test.ts.
// This file covers what Codex adds: APP_ID resolution and HTML/JSON error negotiation.
describe('Codex auth middleware', () => {
  beforeEach(() => {
    stubClerkTestEnv();
    auth.signOut();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('reads the admin role for the configured Codex app id', async () => {
    const app = createTestApp();
    auth.asAdmin('codex', 'user_1');
    expect((await request(app).get('/state')).body).toEqual({
      authenticated: true,
      userId: 'user_1',
      isAdmin: true,
      isCodexAdmin: true,
    });

    vi.stubEnv('APP_ID', 'codex-staging');
    expect((await request(app).get('/state')).body.isCodexAdmin).toBe(false);
    auth.asAdmin('codex-staging', 'user_1');
    expect((await request(app).get('/state')).body.isCodexAdmin).toBe(true);
  });

  it('enforces 401/403 (JSON & HTML negotiation) and allows admin in requireCodexAdmin', async () => {
    const app = createTestApp();
    expect((await request(app).get('/admin').set('Accept', 'application/json')).status).toBe(401);

    auth.asUser('user_1', 'codex');
    const json = await request(app).get('/admin').set('Accept', 'application/json');
    expect(json.status).toBe(403);
    expect(json.body).toEqual({ error: 'Codex admin access required' });

    const html = await request(app).get('/admin').set('Accept', 'text/html');
    expect(html.status).toBe(403);
    expect(html.text).toBe('Codex admin access required');

    auth.asAdmin('codex', 'user_1');
    expect((await request(app).get('/admin')).status).toBe(200);
  });
});
