import { stubClerkTestEnv, testRouteApp, withTestAuth } from '@dark-avian-labs/server-kit/testing';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { warframeAdminImportRouter } from './warframeAdminImportApi.ts';

const auth = withTestAuth();

function createApp() {
  return testRouteApp({
    auth,
    locals: { appId: 'codex' },
    routes: { '/api/warframe/admin': warframeAdminImportRouter },
  });
}

describe('warframeAdminImportRouter CI catalog mode', () => {
  beforeEach(() => {
    stubClerkTestEnv();
    vi.stubEnv('CODEX_CATALOG_MODE', 'ci');
    auth.asAdmin('codex', 'user_admin');
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('rejects non-admin callers with 403', async () => {
    auth.asUser('user_admin', 'codex');
    const res = await request(createApp()).get('/api/warframe/admin/import/status');
    expect(res.status).toBe(403);
  });

  it('returns 409 on POST /import/start and idle CI snapshots on status/stream/reset', async () => {
    const app = createApp();

    const start = await request(app).post('/api/warframe/admin/import/start').send({});
    expect(start.status).toBe(409);
    expect(start.body.error).toMatch(/disabled in production/i);

    const status = await request(app).get('/api/warframe/admin/import/status').expect(200);
    expect(status.body).toMatchObject({ running: false, status: 'idle', mode: 'ci' });

    const stream = await request(app).get('/api/warframe/admin/import/stream').expect(200);
    expect(stream.headers['content-type']).toContain('text/event-stream');
    expect(stream.text).toContain('"mode":"ci"');

    const reset = await request(app).post('/api/warframe/admin/import/reset').expect(200);
    expect(reset.body).toMatchObject({ ok: true, snapshot: { mode: 'ci' } });
  });
});
