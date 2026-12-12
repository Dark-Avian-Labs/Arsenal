import type { SqliteDatabase } from '@dark-avian-labs/server-kit';
import {
  memorySqliteApp,
  stubClerkTestEnv,
  withTestAuth,
  type MemorySqliteApp,
} from '@dark-avian-labs/server-kit/testing';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createSchema as createEpic7Schema } from '../games/epic7/db/schema.ts';
import { epic7Queries as q } from '../games/epic7/index.ts';
import { describeWithSqlite } from '../testing/describeWithSqlite.ts';

const dbState = vi.hoisted(() => ({
  db: null as SqliteDatabase | null,
}));

vi.mock('../epic7DbState.ts', () => ({
  isEpic7DbAvailable: () => true,
  ensureEpic7DbAvailable: () => true,
}));

vi.mock('../games/epic7/index.ts', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../games/epic7/index.ts')>();
  return {
    ...actual,
    getEpic7Db: () => {
      if (!dbState.db) throw new Error('Test DB not initialized');
      return dbState.db;
    },
  };
});

import { epic7ApiRouter } from './epic7Api.ts';

const auth = withTestAuth();
let harness: MemorySqliteApp;

function db(): SqliteDatabase {
  if (!dbState.db) throw new Error('Test DB not initialized');
  return dbState.db;
}

function accountHeroNames(accountId: number): string[] {
  return (
    db().prepare('SELECT name FROM account_heroes WHERE account_id = ? ORDER BY id').all(accountId) as {
      name: string;
    }[]
  ).map((row) => row.name);
}

function accountArtifactNames(accountId: number): string[] {
  return (
    db().prepare('SELECT name FROM account_artifacts WHERE account_id = ? ORDER BY id').all(accountId) as {
      name: string;
    }[]
  ).map((row) => row.name);
}

const hero = { name: 'Arbiter Vildred', class: 'thief', element: 'dark', star_rating: 5 };
const artifact = { name: 'Rosa Hargana', class: 'universal', star_rating: 4 };

describeWithSqlite('Codex Epic7 admin base catalog CRUD', () => {
  let accountA: number;
  let accountB: number;

  beforeEach(() => {
    stubClerkTestEnv();
    auth.signOut();
    harness = memorySqliteApp({
      auth,
      routes: { '/api/epic7': epic7ApiRouter },
      locals: { appId: 'codex' },
      schema: createEpic7Schema,
    });
    dbState.db = harness.db;
    accountA = q.createGameAccount(harness.db, 'user_a', 'Main A', true);
    accountB = q.createGameAccount(harness.db, 'user_b', 'Main B', true);
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    harness.close();
    dbState.db = null;
  });

  describe('authorization', () => {
    const routes: Array<[method: 'get' | 'post' | 'delete', path: string, body?: object]> = [
      ['get', '/api/epic7/admin/base/heroes'],
      ['get', '/api/epic7/admin/base/artifacts'],
      ['post', '/api/epic7/admin/base/heroes', hero],
      ['post', '/api/epic7/admin/base/artifacts', artifact],
      ['delete', '/api/epic7/admin/base/heroes/1'],
      ['delete', '/api/epic7/admin/base/artifacts/1'],
    ];

    it('returns 401 for every admin route when signed out and writes nothing', async () => {
      for (const [method, path, body] of routes) {
        const req = request(harness.app)[method](path).set('Accept', 'application/json');
        const res = body ? await req.send(body) : await req;
        expect(res.status).toBe(401);
        expect(res.body).toEqual({ error: 'Unauthorized' });
      }
      expect(db().prepare('SELECT COUNT(*) AS n FROM base_heroes').get()).toEqual({ n: 0 });
      expect(db().prepare('SELECT COUNT(*) AS n FROM base_artifacts').get()).toEqual({ n: 0 });
    });

    it('returns 403 for a signed-in Codex user and for an admin of another app', async () => {
      for (const signIn of [() => auth.asUser('user_a', 'codex'), () => auth.asAdmin('armory', 'user_a')]) {
        signIn();
        for (const [method, path, body] of routes) {
          const req = request(harness.app)[method](path).set('Accept', 'application/json');
          const res = body ? await req.send(body) : await req;
          expect(res.status).toBe(403);
          expect(res.body).toEqual({ error: 'Admin access required' });
        }
      }
      expect(db().prepare('SELECT COUNT(*) AS n FROM base_heroes').get()).toEqual({ n: 0 });
      expect(accountHeroNames(accountA)).toEqual([]);
    });
  });

  describe('as a Codex admin', () => {
    beforeEach(() => {
      auth.asAdmin('codex', 'user_admin');
    });

    it('creates a base hero, lists it, and copies it onto every existing account', async () => {
      const created = await request(harness.app).post('/api/epic7/admin/base/heroes').send(hero);
      expect(created.status).toBe(200);
      expect(created.body).toEqual({ success: true, hero_id: expect.any(Number) });

      const second = await request(harness.app)
        .post('/api/epic7/admin/base/heroes')
        .send({ name: 'Ras', class: 'knight', element: 'fire', star_rating: 3 });
      expect(second.status).toBe(200);

      const listed = await request(harness.app).get('/api/epic7/admin/base/heroes').expect(200);
      expect(listed.body.heroes).toEqual([
        {
          id: created.body.hero_id,
          name: 'Arbiter Vildred',
          class: 'thief',
          element: 'dark',
          star_rating: 5,
          display_order: 0,
        },
        { id: second.body.hero_id, name: 'Ras', class: 'knight', element: 'fire', star_rating: 3, display_order: 1 },
      ]);

      expect(accountHeroNames(accountA)).toEqual(['Arbiter Vildred', 'Ras']);
      expect(accountHeroNames(accountB)).toEqual(['Arbiter Vildred', 'Ras']);
      const copy = db()
        .prepare('SELECT base_hero_id, rating, display_order FROM account_heroes WHERE account_id = ? AND name = ?')
        .get(accountA, 'Ras');
      expect(copy).toEqual({ base_hero_id: second.body.hero_id, rating: '-', display_order: 1 });

      // A regular user sees the new hero in their own roster.
      auth.asUser('user_b', 'codex');
      const roster = await request(harness.app).get('/api/epic7/heroes').expect(200);
      expect(roster.body.heroes.map((row: { name: string }) => row.name).sort()).toEqual(['Arbiter Vildred', 'Ras']);
    });

    it('creates a base artifact and seeds it on accounts created later', async () => {
      const created = await request(harness.app).post('/api/epic7/admin/base/artifacts').send(artifact);
      expect(created.status).toBe(200);
      expect(created.body).toEqual({ success: true, artifact_id: expect.any(Number) });

      const listed = await request(harness.app).get('/api/epic7/admin/base/artifacts').expect(200);
      expect(listed.body.artifacts).toEqual([
        { id: created.body.artifact_id, name: 'Rosa Hargana', class: 'universal', star_rating: 4, display_order: 0 },
      ]);
      expect(accountArtifactNames(accountA)).toEqual(['Rosa Hargana']);
      expect(accountArtifactNames(accountB)).toEqual(['Rosa Hargana']);

      auth.asUser('user_c', 'codex');
      const account = await request(harness.app).post('/api/epic7/accounts').send({ account_name: 'Fresh' });
      expect(account.status).toBe(200);
      expect(accountArtifactNames(account.body.account_id)).toEqual(['Rosa Hargana']);
      const gauge = db()
        .prepare('SELECT gauge_level FROM account_artifacts WHERE account_id = ?')
        .get(account.body.account_id);
      expect(gauge).toEqual({ gauge_level: 0 });
    });

    it('defaults star_rating to 5 and trims names', async () => {
      const created = await request(harness.app)
        .post('/api/epic7/admin/base/heroes')
        .send({ name: '  Lua  ', class: 'mage', element: 'light' });
      expect(created.status).toBe(200);
      const row = db().prepare('SELECT name, star_rating FROM base_heroes WHERE id = ?').get(created.body.hero_id);
      expect(row).toEqual({ name: 'Lua', star_rating: 5 });
    });

    it('rejects invalid hero and artifact payloads with 400 and persists nothing', async () => {
      const badHeroes: object[] = [
        {},
        { ...hero, name: '   ' },
        { ...hero, name: 'x'.repeat(256) },
        { ...hero, class: 'universal' },
        { ...hero, element: 'water' },
        { ...hero, star_rating: 6 },
        { ...hero, star_rating: 2 },
      ];
      for (const body of badHeroes) {
        const res = await request(harness.app).post('/api/epic7/admin/base/heroes').send(body);
        expect(res.status).toBe(400);
        expect(typeof res.body.error).toBe('string');
      }
      const badArtifacts: object[] = [{}, { ...artifact, class: 'healer' }, { ...artifact, star_rating: 'five' }];
      for (const body of badArtifacts) {
        const res = await request(harness.app).post('/api/epic7/admin/base/artifacts').send(body);
        expect(res.status).toBe(400);
      }
      expect(db().prepare('SELECT COUNT(*) AS n FROM base_heroes').get()).toEqual({ n: 0 });
      expect(db().prepare('SELECT COUNT(*) AS n FROM base_artifacts').get()).toEqual({ n: 0 });
      expect(db().prepare('SELECT COUNT(*) AS n FROM account_heroes').get()).toEqual({ n: 0 });
    });

    it('deletes a base hero together with its account copies and leaves the rest alone', async () => {
      const keep = await request(harness.app).post('/api/epic7/admin/base/heroes').send(hero);
      const drop = await request(harness.app)
        .post('/api/epic7/admin/base/heroes')
        .send({ name: 'Ras', class: 'knight', element: 'fire', star_rating: 3 });
      // A hero a user added by hand (no base_hero_id) must survive base deletes.
      db()
        .prepare('INSERT INTO account_heroes (account_id, name, class, element, star_rating) VALUES (?, ?, ?, ?, ?)')
        .run(accountA, 'Custom', 'ranger', 'ice', 4);

      const res = await request(harness.app).delete('/api/epic7/admin/base/heroes/' + drop.body.hero_id);
      expect(res.status).toBe(200);
      expect(res.body).toEqual({ success: true });

      const listed = await request(harness.app).get('/api/epic7/admin/base/heroes').expect(200);
      expect(listed.body.heroes.map((row: { id: number }) => row.id)).toEqual([keep.body.hero_id]);
      expect(accountHeroNames(accountA)).toEqual(['Arbiter Vildred', 'Custom']);
      expect(accountHeroNames(accountB)).toEqual(['Arbiter Vildred']);

      const again = await request(harness.app).delete('/api/epic7/admin/base/heroes/' + drop.body.hero_id);
      expect(again.status).toBe(404);
      expect(again.body).toEqual({ error: 'Base hero not found' });
    });

    it('deletes a base artifact together with its account copies', async () => {
      const keep = await request(harness.app).post('/api/epic7/admin/base/artifacts').send(artifact);
      const drop = await request(harness.app)
        .post('/api/epic7/admin/base/artifacts')
        .send({ name: 'Elbris Ritual Sword', class: 'knight', star_rating: 5 });

      const res = await request(harness.app).delete('/api/epic7/admin/base/artifacts/' + drop.body.artifact_id);
      expect(res.status).toBe(200);

      const listed = await request(harness.app).get('/api/epic7/admin/base/artifacts').expect(200);
      expect(listed.body.artifacts.map((row: { id: number }) => row.id)).toEqual([keep.body.artifact_id]);
      expect(accountArtifactNames(accountA)).toEqual(['Rosa Hargana']);
      expect(accountArtifactNames(accountB)).toEqual(['Rosa Hargana']);

      const missing = await request(harness.app).delete('/api/epic7/admin/base/artifacts/9999');
      expect(missing.status).toBe(404);
      expect(missing.body).toEqual({ error: 'Base artifact not found' });
    });

    it('rejects non-numeric and non-positive ids on delete with 400', async () => {
      for (const id of ['abc', '0', '-3', '1.5']) {
        const heroRes = await request(harness.app).delete('/api/epic7/admin/base/heroes/' + id);
        expect(heroRes.status).toBe(400);
        const artifactRes = await request(harness.app).delete('/api/epic7/admin/base/artifacts/' + id);
        expect(artifactRes.status).toBe(400);
      }
    });
  });
});
