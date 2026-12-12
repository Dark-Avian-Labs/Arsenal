import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { stubClerkTestEnv, withTestAuth, type TestSessionClaims } from '@dark-avian-labs/server-kit/testing';
import express, { type Express } from 'express';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import type { UnifiedDataPaths } from './config.ts';
/**
 * Boots the real Codex, Armory, Outfitter and BudgetPlanner apps behind 'createArsenalHostApp'
 * the way 'index.ts' does, each on its own throwaway SQLite files, and checks that host routing,
 * sessions, admin roles and per-user data never cross from one app into another.
 */
const ENV_KEYS = [
  'ARSENAL_SKIP_LOAD_ENV',
  'ARSENAL_UNIFIED_HOST',
  'APP_ID',
  'APP_NAME',
  'DATA_DIR',
  'BASE_DOMAIN',
  'WARFRAME_DB_PATH',
  'WARFRAME_CATALOG_DB_PATH',
  'EPIC7_DB_PATH',
  'WOR_DB_PATH',
  'WOR_CATALOG_DB_PATH',
  'WARFRAME_IMAGES_DIR',
  'WOR_IMAGES_DIR',
  'ARMORY_DB_PATH',
  'USER_DB_PATH',
  'ARMORY_IMAGES_DIR',
  'CODEX_WARFRAME_CATALOG_DB_PATH',
  'CODEX_WARFRAME_IMAGES_DIR',
  'OUTFITTER_DB_PATH',
  'HERO_IMAGES_DIR',
  'CODEX_WOR_DB_PATH',
  'CODEX_WOR_IMAGES_DIR',
  'BUDGET_DB_PATH',
  'CODEX_AUTO_SCRAPE_ON_BOOT',
] as const;
const HOSTS = {
  codex: 'codex.darkavianlabs.com',
  armory: 'armory.darkavianlabs.com',
  outfitter: 'outfitter.darkavianlabs.com',
  budget: 'budget.darkavianlabs.com',
} as const;
const auth = withTestAuth();
let savedEnv: Record<string, string | undefined> = {};
let tmpDir: string;
let paths: UnifiedDataPaths;
let host: Express;
let closeAll: () => void = () => {};
function claims(email: string, apps: Record<string, 'admin' | 'user'> = {}): TestSessionClaims {
  return { email, metadata: { apps } };
}
function signInA(apps: Record<string, 'admin' | 'user'> = {}): void {
  auth.signIn('user_a', claims('a@example.test', apps));
}
function signInB(apps: Record<string, 'admin' | 'user'> = {}): void {
  auth.signIn('user_b', claims('b@example.test', apps));
}
function get(hostName: string, url: string) {
  return request(host).get(url).set('Host', hostName).set('Accept', 'application/json');
}
function post(hostName: string, url: string, body: object) {
  return request(host)
    .post(url)
    .set('Host', hostName)
    .set('Accept', 'application/json')
    .set('Authorization', 'Bearer test-session-token')
    .send(body);
}
beforeAll(async () => {
  savedEnv = Object.fromEntries(ENV_KEYS.map((key) => [key, process.env[key]]));
  stubClerkTestEnv();
  vi.stubEnv('APP_PUBLIC_BASE_URL', 'https://darkavianlabs.com');
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'arsenal-unified-host-'));
  vi.resetModules();
  const { applyUnifiedSubAppEnv } = await import('./config.ts');
  paths = applyUnifiedSubAppEnv(tmpDir);
  process.env.CODEX_AUTO_SCRAPE_ON_BOOT = '1';
  const [
    { createArsenalHostApp },
    codexApp,
    codexInit,
    armoryApp,
    armoryInit,
    armoryDb,
    outfitterApp,
    outfitterInit,
    budgetApp,
    budgetDb,
  ] = await Promise.all([
    import('./hostRouter.ts'),
    import('codex/server'),
    import('codex/init'),
    import('armory/server'),
    import('armory/init'),
    import('armory/db'),
    import('outfitter/server'),
    import('outfitter/init'),
    import('budget-planner/server'),
    import('budget-planner/db'),
  ]);
  await codexInit.initCodex({ syncSnapshots: false });
  armoryInit.initArmory();
  outfitterInit.initOutfitter();
  const insertBuild = armoryDb.getUserDb().prepare(
    `INSERT INTO builds (clerk_user_id, name, equipment_type, equipment_unique_name, mod_config)
     VALUES (?, ?, 'primary', '/Lotus/Weapons/Test', '{"slots":[]}')`,
  );
  insertBuild.run('user_a', 'A build');
  insertBuild.run('user_b', 'B build');
  const hostApp = createArsenalHostApp({
    appVersion: '9.9.9-test',
    trustProxy: false,
    allowHeaderOverride: false,
    apps: {
      codex: codexApp.createApp().app,
      armory: armoryApp.createApp().app,
      outfitter: outfitterApp.createApp().app,
      'budget-planner': budgetApp.createApp().app,
    },
  });
  host = express();
  host.use(auth.middleware);
  host.use(hostApp);
  closeAll = () => {
    codexInit.closeCodex();
    armoryInit.closeArmory();
    outfitterInit.closeOutfitter();
    budgetDb.closeAppDb();
  };
});
afterAll(() => {
  try {
    closeAll();
  } finally {
    vi.unstubAllEnvs();
    for (const [key, value] of Object.entries(savedEnv)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    vi.resetModules();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
beforeEach(() => {
  auth.signOut();
});
describe('unified Arsenal host: cross-app isolation', () => {
  it('keeps every app on its own SQLite file inside the data dir', () => {
    const files = [paths.epic7Db, paths.armoryDb, paths.armoryUserDb, paths.outfitterDb, paths.budgetDb];
    expect(new Set(files).size).toBe(files.length);
    for (const file of files) {
      expect(path.dirname(file)).toBe(tmpDir);
      expect(fs.existsSync(file)).toBe(true);
    }
  });
  it('serves each app only on its own host and keeps host-level routes shared', async () => {
    const health = await get(HOSTS.armory, '/healthz').expect(200);
    expect(health.body).toEqual({
      ok: true,
      service: 'arsenal',
      apps: ['codex', 'armory', 'outfitter', 'budget-planner'],
    });
    expect((await get(HOSTS.budget, '/api/version').expect(200)).body).toEqual({ version: '9.9.9-test' });
    signInA();
    // Codex's Epic7 API only exists on the Codex host.
    expect((await get(HOSTS.codex, '/api/epic7/accounts')).status).toBe(200);
    for (const other of [HOSTS.armory, HOSTS.outfitter, HOSTS.budget]) {
      expect((await get(other, '/api/epic7/accounts')).status).toBe(404);
    }
    // Armory's builds API only exists on the Armory host.
    expect((await get(HOSTS.armory, '/api/builds')).status).toBe(200);
    for (const other of [HOSTS.outfitter, HOSTS.budget]) {
      expect((await get(other, '/api/builds')).status).toBe(404);
    }
    // Budget plans only exist on the Budget host.
    expect((await get(HOSTS.budget, '/api/plans')).status).toBe(200);
    for (const other of [HOSTS.codex, HOSTS.armory, HOSTS.outfitter]) {
      expect((await get(other, '/api/plans')).status).toBe(404);
    }
  });
  it('rejects signed-out requests on every app', async () => {
    expect((await get(HOSTS.codex, '/api/epic7/accounts')).status).toBe(401);
    expect((await get(HOSTS.armory, '/api/builds')).status).toBe(401);
    expect((await get(HOSTS.outfitter, '/api/accounts')).status).toBe(401);
    expect((await get(HOSTS.budget, '/api/plans')).status).toBe(401);
  });
  it('honours an app admin role only on that app', async () => {
    const codexAdmin = () => get(HOSTS.codex, '/api/epic7/admin/base/heroes');
    // The artifact-slots PATCH is Armory's admin route. An empty body passes the gate and fails
    // validation (400), so admins see 400 while everyone else is stopped at 403.
    const armoryAdmin = () =>
      request(host)
        .patch('/api/admin/catalog/artifact-slots')
        .set('Host', HOSTS.armory)
        .set('Accept', 'application/json')
        .set('Authorization', 'Bearer test-session-token')
        .send({});
    signInA({ codex: 'admin' });
    expect((await codexAdmin()).status).toBe(200);
    expect((await armoryAdmin()).status).toBe(403);
    signInA({ armory: 'admin' });
    expect((await codexAdmin()).status).toBe(403);
    expect((await armoryAdmin()).status).toBe(400);
    signInA({ outfitter: 'admin', budgetplanner: 'admin' });
    expect((await codexAdmin()).status).toBe(403);
    expect((await armoryAdmin()).status).toBe(403);
    signInB({ codex: 'user', armory: 'user' });
    expect((await codexAdmin()).status).toBe(403);
    expect((await armoryAdmin()).status).toBe(403);
  });
  it('keeps per-user data apart within and across apps', async () => {
    signInA();
    expect((await post(HOSTS.codex, '/api/epic7/accounts', { account_name: 'A main' })).status).toBe(200);
    expect((await post(HOSTS.outfitter, '/api/accounts', { account_name: 'A outfit' })).status).toBe(201);
    expect((await post(HOSTS.budget, '/api/plans', { name: 'A plan' })).status).toBe(201);
    const codexA = await get(HOSTS.codex, '/api/epic7/accounts').expect(200);
    expect(codexA.body.accounts.map((a: { account_name: string }) => a.account_name)).toEqual(['A main']);
    const outfitA = await get(HOSTS.outfitter, '/api/accounts').expect(200);
    expect(outfitA.body.accounts.map((a: { account_name: string }) => a.account_name)).toEqual(['A outfit']);
    const plansA = await get(HOSTS.budget, '/api/plans').expect(200);
    expect(plansA.body.plans.map((p: { name: string }) => p.name)).toEqual(['A plan']);
    const buildsA = await get(HOSTS.armory, '/api/builds').expect(200);
    expect(buildsA.body.builds.map((b: { name: string }) => b.name)).toEqual(['A build']);
    signInB();
    expect((await get(HOSTS.codex, '/api/epic7/accounts').expect(200)).body.accounts).toEqual([]);
    expect((await get(HOSTS.outfitter, '/api/accounts').expect(200)).body.accounts).toEqual([]);
    expect((await get(HOSTS.budget, '/api/plans').expect(200)).body.plans).toEqual([]);
    const buildsB = await get(HOSTS.armory, '/api/builds').expect(200);
    expect(buildsB.body.builds.map((b: { name: string }) => b.name)).toEqual(['B build']);
    // B cannot reach A's plan by id.
    const planId = plansA.body.plans[0].id as number;
    expect([403, 404]).toContain((await get(HOSTS.budget, '/api/plans/' + planId)).status);
    // An Outfitter account of the same name does not leak into Codex and vice versa.
    expect((await post(HOSTS.codex, '/api/epic7/accounts', { account_name: 'A outfit' })).status).toBe(200);
    signInA();
    const codexAgain = await get(HOSTS.codex, '/api/epic7/accounts').expect(200);
    expect(codexAgain.body.accounts.map((a: { account_name: string }) => a.account_name)).toEqual(['A main']);
  });
  it('does not let a spoofed app header or forwarded host pick another app', async () => {
    signInA();
    const res = await request(host)
      .get('/api/plans')
      .set('Host', HOSTS.codex)
      .set('X-Arsenal-App', 'budget-planner')
      .set('X-Forwarded-Host', HOSTS.budget)
      .set('Accept', 'application/json');
    expect(res.status).toBe(404);
  });
});
