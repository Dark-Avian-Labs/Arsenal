import type { SqliteDatabase } from '@dark-avian-labs/server-kit';
import {
  memorySqliteApp,
  stubClerkTestEnv,
  withTestAuth,
  type MemorySqliteApp,
} from '@dark-avian-labs/server-kit/testing';
import type express from 'express';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createAppSchema } from '../db/appDb.ts';

const dbState = vi.hoisted(() => ({
  db: null as SqliteDatabase | null,
}));

vi.mock('../db/appDb.ts', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../db/appDb.ts')>();
  return {
    ...actual,
    getAppDb: () => {
      if (!dbState.db) throw new Error('test database is not open');
      return dbState.db;
    },
  };
});

import { accountsRouter } from './accounts.ts';
import { artifactsRouter } from './artifacts.ts';
import { gearRouter } from './gear.ts';

const auth = withTestAuth();
let harness: MemorySqliteApp;

function seedSchema(db: SqliteDatabase): void {
  createAppSchema(db);
  db.prepare(
    `INSERT INTO catalog_heroes (slug, name, class, faction, rarity, star_rating)
     VALUES ('ezio', 'Ezio', 'fighter', 'watchguard', 'legendary', 5)`,
  ).run();
  db.prepare(
    `INSERT INTO catalog_artifacts (
       slug, name, rarity, star_rating, exclusive_hero_slug, is_universal
     ) VALUES ('golden-scarab', 'Golden Scarab', 'mythic', 5, null, 0)`,
  ).run();
}

/** Mirrors server-kit's JSON error handler so thrown HTTP errors keep their status. */
function errorHandler(err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction): void {
  const maybe = err as { status?: unknown; expose?: unknown; message?: unknown };
  const status = typeof maybe.status === 'number' ? maybe.status : 500;
  const message =
    maybe.expose === true && typeof maybe.message === 'string' && status < 500
      ? maybe.message
      : status === 500
        ? 'Internal server error'
        : 'Request failed';
  res.status(status).json({ error: message });
}

function weapon(mainBonus = 1.2) {
  return {
    slot: 'weapon',
    set_key: 'calamity',
    prefix: 'none',
    main_stat: 'atk',
    main_value: 1056,
    main_bonus: mainBonus,
    substats: [],
    equipped_hero_slug: 'ezio',
  };
}
function artifactBody() {
  return {
    catalog_slug: 'golden-scarab',
    level: 25,
    promotion: 5,
    hp_base: 4650,
    hp_bonus: 2520,
    atk_base: 1497,
    atk_bonus: 335,
    secondary_stat: 'atkSpd',
    secondary_value: 49,
  };
}
describe('signed-in account content', () => {
  beforeEach(() => {
    stubClerkTestEnv();
    auth.signOut();
    harness = memorySqliteApp({
      auth,
      routes: { '/api/accounts': accountsRouter, '/api/gear': gearRouter, '/api/artifacts': artifactsRouter },
      schema: seedSchema,
    });
    harness.app.use(errorHandler);
    dbState.db = harness.db;
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    harness.close();
    dbState.db = null;
  });
  it('rejects account, gear, and artifact reads when signed out', async () => {
    const { app } = harness;
    expect((await request(app).get('/api/accounts')).status).toBe(401);
    expect((await request(app).get('/api/gear')).status).toBe(401);
    expect((await request(app).get('/api/artifacts')).status).toBe(401);
  });
  it('creates an account for the signed-in user and hides it from someone else', async () => {
    const { app } = harness;
    auth.signIn('user_a');
    const created = await request(app).post('/api/accounts').send({ account_name: 'Main' });
    expect(created.status).toBe(201);
    expect(created.body.account.account_name).toBe('Main');
    expect(created.body.account.is_active).toBe(1);
    const mine = await request(app).get('/api/accounts');
    expect(mine.body.accounts).toHaveLength(1);
    expect(mine.body.current_account_id).toBe(created.body.account.id);
    auth.signIn('user_b');
    const theirs = await request(app).get('/api/accounts');
    expect(theirs.body.accounts).toEqual([]);
    expect(theirs.body.current_account_id).toBeNull();
    const stolen = await request(app).post('/api/accounts/switch').send({ account_id: created.body.account.id });
    expect(stolen.status).toBe(404);
    auth.signIn('user_a');
    const stillMine = await request(app).get('/api/accounts');
    expect(stillMine.body.accounts.map((row: { account_name: string }) => row.account_name)).toEqual(['Main']);
  });
  it('scopes workshop plans to the active account and leaves the gear unchanged', async () => {
    const { app } = harness;
    auth.signIn('user_a');
    await request(app).post('/api/accounts').send({ account_name: 'Main' });
    const gear = (await request(app).post('/api/gear').send(weapon())).body.gear;
    const url = '/api/gear/' + gear.id + '/shortlist';
    const plan = { tool: 'evolution_gem', set: 'warlord', stat: null, replacement: null, rolls: {} };
    await request(app).put(url).send({ plan }).expect(200);
    await request(app)
      .put(url)
      .send({ plan: { ...plan, tool: 'bogus' } })
      .expect(400);
    auth.signIn('user_b');
    await request(app).post('/api/accounts').send({ account_name: 'Other' });
    await request(app).put(url).send({ plan: null }).expect(404);
    auth.signIn('user_a');
    const before = (await request(app).get('/api/gear')).body.gear[0];
    expect(JSON.parse(before.workshop_plan)).toEqual(plan);
    await request(app).put(url).send({ plan: null }).expect(200);
    expect((await request(app).get('/api/gear')).body.gear[0]).toEqual(gear);
  });
  it('rejects an empty account name', async () => {
    auth.signIn('user_a');
    const res = await request(harness.app).post('/api/accounts').send({ account_name: '  ' });
    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/Account name/);
  });
  it('keeps gear on the owning account and replaces the equipped weapon', async () => {
    const { app } = harness;
    auth.signIn('user_a');
    await request(app).post('/api/accounts').send({ account_name: 'Main' });
    const first = await request(app).post('/api/gear').send(weapon(1.2));
    expect(first.status).toBe(201);
    expect(first.body.gear.equipped_hero_slug).toBe('ezio');
    const second = await request(app).post('/api/gear').send(weapon(2.4));
    expect(second.status).toBe(201);
    expect(second.body.gear.equipped_hero_slug).toBe('ezio');
    const listed = await request(app).get('/api/gear');
    const pieces = listed.body.gear as { id: number; equipped_hero_slug: string | null }[];
    expect(pieces.find((piece) => piece.id === first.body.gear.id)?.equipped_hero_slug).toBeNull();
    expect(pieces.find((piece) => piece.id === second.body.gear.id)?.equipped_hero_slug).toBe('ezio');
    auth.signIn('user_b');
    await request(app).post('/api/accounts').send({ account_name: 'Alt' });
    const hidden = await request(app).get('/api/gear');
    expect(hidden.body.gear).toEqual([]);
    const removed = await request(app).delete(`/api/gear/${second.body.gear.id}`);
    expect(removed.status).toBe(404);
    auth.signIn('user_a');
    const stillThere = await request(app).get('/api/gear');
    expect(stillThere.body.gear).toHaveLength(2);
  });
  it('rejects gear writes until the user has an account', async () => {
    auth.signIn('user_a');
    const res = await request(harness.app).post('/api/gear').send(weapon());
    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/game account/);
  });
  it('keeps artifacts on the owning account', async () => {
    const { app } = harness;
    auth.signIn('user_a');
    await request(app).post('/api/accounts').send({ account_name: 'Main' });
    const created = await request(app).post('/api/artifacts').send(artifactBody());
    expect(created.status).toBe(201);
    expect(created.body.artifact.catalog_slug).toBe('golden-scarab');
    const unknown = await request(app)
      .post('/api/artifacts')
      .send({ ...artifactBody(), catalog_slug: 'nope' });
    expect(unknown.status).toBe(400);
    expect(unknown.body.error).toMatch(/Unknown artifact/);
    auth.signIn('user_b');
    await request(app).post('/api/accounts').send({ account_name: 'Alt' });
    const hidden = await request(app).get('/api/artifacts');
    expect(hidden.body.artifacts).toEqual([]);
    const removed = await request(app).delete(`/api/artifacts/${created.body.artifact.id}`);
    expect(removed.status).toBe(404);
    auth.signIn('user_a');
    const stillThere = await request(app).get('/api/artifacts');
    expect(stillThere.body.artifacts).toHaveLength(1);
  });
});
