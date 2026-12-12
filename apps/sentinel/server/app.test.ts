import { stubClerkTestEnv, withTestAuth } from '@dark-avian-labs/server-kit/testing';
import express from 'express';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import type { AppBundle } from './app.ts';
import { createApp } from './app.ts';
import { APP_ID } from './config.ts';
import { closeMetricsDb } from './metrics/db.ts';

let bundle: AppBundle;

beforeAll(() => {
  bundle = createApp();
});

afterAll(() => {
  closeMetricsDb();
});

describe('sentinel app wiring', () => {
  it('exposes /readyz and /api/health and gates /api/auth/me, /api/fleet, and /api/actions', async () => {
    expect((await request(bundle.app).get('/readyz')).status).toBe(200);
    expect((await request(bundle.app).get('/api/health')).status).toBe(200);
    expect((await request(bundle.app).get('/api/auth/me')).status).toBe(401);
    expect((await request(bundle.app).get('/api/fleet')).status).toBe(401);
    expect((await request(bundle.app).get('/api/actions/runs')).status).toBe(401);
  });

  it('allows POST /api/ingest to bypass the cross-site guard for server-to-server agents', async () => {
    const res = await request(bundle.app)
      .post('/api/ingest')
      .set('Sec-Fetch-Site', 'cross-site')
      .set('Authorization', 'Bearer test-ingest-token')
      .send({ samples: [{ kind: 'process', appId: 'codex', cpu: 2 }] });
    expect(res.status).toBe(204);
  });
});

describe('sentinel admin gates with a Clerk session', () => {
  const auth = withTestAuth();

  beforeEach(() => {
    stubClerkTestEnv();
    auth.signOut();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('lets signed-in users read /api/auth/me but keeps fleet and actions admin-only', async () => {
    const host = express();
    host.use(auth.middleware);
    host.use(bundle.app);

    auth.asUser('user_1', APP_ID);
    const me = await request(host).get('/api/auth/me');
    expect(me.status).toBe(200);
    expect(me.body).toEqual({ authenticated: true, userId: 'user_1', isAdmin: false });
    expect((await request(host).get('/api/fleet')).status).toBe(403);
    expect((await request(host).get('/api/actions/runs')).status).toBe(403);

    auth.asAdmin(APP_ID, 'user_1');
    expect((await request(host).get('/api/auth/me')).body.isAdmin).toBe(true);
    expect((await request(host).get('/api/fleet')).status).toBe(200);
    expect((await request(host).get('/api/actions/runs')).status).toBe(200);
  });
});
