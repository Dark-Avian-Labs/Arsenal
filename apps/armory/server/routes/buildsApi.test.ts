import { openMemorySqlite, type SqliteDatabase } from '@dark-avian-labs/server-kit';
import { stubClerkTestEnv, testRouteApp, withTestAuth } from '@dark-avian-labs/server-kit/testing';
import { createWarframeCatalogSchema } from '@dark-avian-labs/warframe-catalog/server';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { __catalogResponseCacheTest } from '../cache/catalogResponseCache.ts';
import { createMemoryUserDb, insertTestBuild, insertTestLoadout, linkLoadoutBuild } from '../testing/memoryUserDb.ts';
import { MAX_BUILDS_PER_USER, MAX_NAME_LENGTH } from './apiShared.ts';
import { minimalModConfig } from './modConfigValidation.ts';

const dbState = vi.hoisted(() => ({
  catalogDb: null as SqliteDatabase | null,
  db: null as SqliteDatabase | null,
}));

vi.mock('../auth/armoryUsers.ts', () => ({
  DELETED_USER_LABEL: 'Deleted User',
  getOwnerDisplayName: (_id: string, map: Map<string, string>) => map.get(_id) ?? 'User',
  getOwnerUsernames: () => new Map(),
  resolveOwnerUsernames: async (ids: string[]) => new Map(ids.map((id) => [id, 'testuser'])),
  resolveClerkUserIdByUsername: () => null,
}));

vi.mock('../db/connection.ts', () => ({
  getCatalogDb: () => {
    if (!dbState.catalogDb) throw new Error('Test catalog DB not initialized');
    return dbState.catalogDb;
  },
  getUserDb: () => {
    if (!dbState.db) throw new Error('Test user DB not initialized');
    return dbState.db;
  },
}));

import { apiRouter } from './api.ts';

const auth = withTestAuth();

beforeEach(() => {
  stubClerkTestEnv();
});

afterEach(() => {
  vi.unstubAllEnvs();
});

function createTestApp() {
  return testRouteApp({ auth, locals: { appId: 'armory' }, routes: { '/api': apiRouter } });
}

describe('builds API routes', () => {
  beforeEach(() => {
    auth.signOut();
    dbState.catalogDb?.close();
    dbState.db?.close();
    dbState.catalogDb = openMemorySqlite();
    createWarframeCatalogSchema(dbState.catalogDb);
    dbState.db = createMemoryUserDb();
  });

  afterEach(() => {
    __catalogResponseCacheTest.bust();
    dbState.catalogDb?.close();
    dbState.catalogDb = null;
    dbState.db?.close();
    dbState.db = null;
  });

  it('returns 401 when creating a build unauthenticated', async () => {
    const res = await request(createTestApp()).post('/api/builds').send({
      name: 'Test',
      equipment_type: 'warframe',
      equipment_unique_name: '/Lotus/Powersuits/Excalibur/Excalibur',
      mod_config: minimalModConfig(),
    });
    expect(res.status).toBe(401);
  });

  it('returns 400 for invalid mod_config', async () => {
    auth.signIn('user_owner');
    const res = await request(createTestApp())
      .post('/api/builds')
      .send({
        name: 'Test',
        equipment_type: 'warframe',
        equipment_unique_name: '/Lotus/Powersuits/Excalibur/Excalibur',
        mod_config: { slots: 'not-an-array' },
      });
    expect(res.status).toBe(400);
    expect(res.body.error).toBe('Invalid mod_config');
  });

  it('creates a build with valid payload', async () => {
    auth.signIn('user_owner');
    const res = await request(createTestApp()).post('/api/builds').send({
      name: 'Test',
      equipment_type: 'warframe',
      equipment_unique_name: '/Lotus/Powersuits/Excalibur/Excalibur',
      mod_config: minimalModConfig(),
      visibility: 'public',
    });
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.id).toBeGreaterThan(0);
  });

  it('hides private builds from non-owners with 404', async () => {
    insertTestBuild(dbState.db!, { name: 'Private', visibility: 'private' });
    auth.signIn('user_other');
    const res = await request(createTestApp()).get('/api/builds/1');
    expect(res.status).toBe(404);
  });

  it('lets Armory admins read private builds of other users (moderation override)', async () => {
    insertTestBuild(dbState.db!, { name: 'Private', visibility: 'private' });
    auth.asAdmin('armory', 'user_admin');
    const res = await request(createTestApp()).get('/api/builds/1');
    expect(res.status).toBe(200);
    expect(res.body.build.name).toBe('Private');
    expect(res.body.is_owner).toBe(false);
  });

  it('copies an editable build into the admin’s private builds without changing the owner’s original', async () => {
    const app = createTestApp();
    const id = insertTestBuild(dbState.db!, { name: 'Original', visibility: 'public' });
    auth.asAdmin('armory', 'user_admin');
    const source = await request(app).get(`/api/builds/${id}`).expect(200);
    expect(source.body).toMatchObject({ can_edit: true, is_owner: false });

    const copy = await request(app).post(`/api/builds/${id}/copy`).send({ name: 'Original 2' }).expect(200);
    expect(copy.body.id).not.toBe(id);
    const saved = await request(app).get(`/api/builds/${copy.body.id}`).expect(200);
    expect(saved.body).toMatchObject({ is_owner: true, build: { name: 'Original 2', visibility: 'private' } });

    auth.signIn('user_owner');
    const original = await request(app).get(`/api/builds/${id}`).expect(200);
    expect(original.body).toMatchObject({ is_owner: true, build: source.body.build });
  });

  it('allows reading public builds from non-owners', async () => {
    insertTestBuild(dbState.db!, { name: 'Public', visibility: 'public' });
    auth.signIn('user_other');
    const res = await request(createTestApp()).get('/api/builds/1');
    expect(res.status).toBe(200);
    expect(res.body.build.name).toBe('Public');
    expect(res.body.is_owner).toBe(false);
  });

  it('denies unlisted builds without share token', async () => {
    insertTestBuild(dbState.db!, {
      name: 'Unlisted',
      visibility: 'unlisted',
      shareToken: 'share-abc123',
    });
    auth.signIn('user_other');
    const denied = await request(createTestApp()).get('/api/builds/1');
    expect(denied.status).toBe(404);
  });

  it('allows unlisted builds with matching share token', async () => {
    insertTestBuild(dbState.db!, {
      name: 'Unlisted',
      visibility: 'unlisted',
      shareToken: 'share-abc123',
    });
    auth.signIn('user_other');
    const allowed = await request(createTestApp()).get('/api/builds/1?token=share-abc123');
    expect(allowed.status).toBe(200);
    expect(allowed.body.build.name).toBe('Unlisted');
    expect(allowed.body.build.share_token).toBeUndefined();
  });

  it('returns share_token to owners for unlisted builds', async () => {
    insertTestBuild(dbState.db!, {
      name: 'Unlisted',
      visibility: 'unlisted',
      shareToken: 'share-abc123',
    });
    auth.signIn('user_owner');
    const res = await request(createTestApp()).get('/api/builds/1');
    expect(res.status).toBe(200);
    expect(res.body.build.share_token).toBe('share-abc123');
  });

  it('opens unlisted builds through an unlisted loadout link, and only that way', async () => {
    const db = dbState.db!;
    const linked = insertTestBuild(db, { visibility: 'unlisted', shareToken: 'build-token' });
    const privateLinked = insertTestBuild(db, { visibility: 'private' });
    const unlinked = insertTestBuild(db, { visibility: 'unlisted', shareToken: 'other-token' });
    const loadout = insertTestLoadout(db, { visibility: 'unlisted', shareToken: 'loadout-token' });
    linkLoadoutBuild(db, loadout, linked, 'warframe');
    linkLoadoutBuild(db, loadout, privateLinked, 'primary');
    auth.signIn('user_other');
    const app = createTestApp();
    const via = (buildId: number, token: string) =>
      request(app).get(`/api/builds/${buildId}?loadout=${loadout}&token=${token}`);

    const allowed = await via(linked, 'loadout-token');
    expect(allowed.status).toBe(200);
    expect(allowed.body.build.share_token).toBeUndefined();
    expect((await via(linked, 'wrong-token')).status).toBe(404);
    expect((await via(privateLinked, 'loadout-token')).status).toBe(404);
    expect((await via(unlinked, 'loadout-token')).status).toBe(404);

    db.prepare("UPDATE loadouts SET visibility = 'private' WHERE id = ?").run(loadout);
    expect((await via(linked, 'loadout-token')).status).toBe(404);
  });

  it('rejects build updates whose name exceeds MAX_NAME_LENGTH', async () => {
    insertTestBuild(dbState.db!, { name: 'Public', visibility: 'public' });
    auth.signIn('user_owner');
    const res = await request(createTestApp())
      .put('/api/builds/1')
      .send({
        name: 'x'.repeat(MAX_NAME_LENGTH + 1),
        mod_config: minimalModConfig(),
      });
    expect(res.status).toBe(400);
    expect(res.body.error).toBe('Invalid name');
  });

  it('rejects create when the per-user build cap is reached', async () => {
    dbState.db!.transaction(() => {
      for (let i = 0; i < MAX_BUILDS_PER_USER; i += 1) {
        insertTestBuild(dbState.db!, {
          name: `Build ${i}`,
          equipmentUniqueName: `/Lotus/Powersuits/Excalibur/Excalibur${i}`,
        });
      }
    })();
    auth.signIn('user_owner');
    const res = await request(createTestApp()).post('/api/builds').send({
      name: 'Overflow',
      equipment_type: 'warframe',
      equipment_unique_name: '/Lotus/Powersuits/Excalibur/Overflow',
      mod_config: minimalModConfig(),
    });
    expect(res.status).toBe(403);
    expect(res.body.error).toBe(`Build limit reached (max ${MAX_BUILDS_PER_USER} per user)`);
  });

  it('only discovers public builds and loadouts, including when combining equipment filters', async () => {
    const db = dbState.db!,
      app = createTestApp();
    const frame = insertTestBuild(db, { name: 'Find frame', visibility: 'public', equipmentUniqueName: 'Frame' });
    const gun = insertTestBuild(db, {
      name: 'Find gun',
      visibility: 'public',
      equipmentUniqueName: 'Gun',
      equipmentType: 'primary',
    });
    const kit = insertTestLoadout(db, { name: 'Find kit', visibility: 'public' });
    linkLoadoutBuild(db, kit, frame);
    linkLoadoutBuild(db, kit, gun, 'primary');
    for (const visibility of ['private', 'unlisted']) {
      const hidden = insertTestBuild(db, { visibility, name: 'Find hidden', equipmentUniqueName: visibility });
      linkLoadoutBuild(db, kit, hidden, visibility === 'private' ? 'secondary' : 'melee');
      linkLoadoutBuild(db, insertTestLoadout(db, { visibility, name: 'Find secret' }), frame);
    }
    const get = async (path: string) =>
      (
        await request(app)
          .get('/api/' + path)
          .expect(200)
      ).body;
    const search = await get('search?q=find&community=1');
    expect(search.builds).toHaveLength(2);
    expect(search.loadouts).toEqual([{ id: kit, name: 'Find kit' }]);
    auth.asAdmin('armory', 'user_owner');
    const latest = await get('builds/latest?limit=2');
    expect(latest.builds).toHaveLength(2);
    expect(latest.moreBuilds).toBe(false);
    expect(latest.builds[0]).not.toHaveProperty('owner_user_id');
    expect((await get('builds/latest?limit=1')).moreBuilds).toBe(true);
    expect((await get('builds/catalog')).entries.map((e: { loadout_count: number }) => e.loadout_count)).toEqual([
      1, 1,
    ]);
    const found = await get('builds/by-equipment?equipment_type=warframe&equipment_unique_name=Frame');
    expect(found.loadouts).toHaveLength(1);
    expect(found.loadouts[0].builds).toHaveLength(2);
    expect((await get('builds/loadouts?item=Frame&item=Gun')).loadouts).toHaveLength(1);
    expect((await get('builds/loadouts?item=Frame&item=unlisted')).loadouts).toEqual([]);
  });

  it('caches public build catalog responses and busts on create', async () => {
    insertTestBuild(dbState.db!, {
      name: 'Public',
      visibility: 'public',
    });

    const first = await request(createTestApp()).get('/api/builds/catalog');
    expect(first.status).toBe(200);
    expect(first.headers['cache-control']).toBe('public, max-age=30');
    expect(first.body.entries).toEqual([
      {
        equipment_type: 'warframe',
        equipment_unique_name: '/Lotus/Powersuits/Excalibur/Excalibur',
        build_count: 1,
        loadout_count: 0,
      },
    ]);

    const etag = first.headers.etag;
    expect(etag).toEqual(expect.any(String));
    const cached = await request(createTestApp()).get('/api/builds/catalog').set('If-None-Match', String(etag));
    expect(cached.status).toBe(304);

    auth.signIn('user_owner');
    const created = await request(createTestApp()).post('/api/builds').send({
      name: 'Second',
      equipment_type: 'primary',
      equipment_unique_name: '/Lotus/Weapons/Tenno/Rifle/Rifle',
      mod_config: minimalModConfig(),
      visibility: 'public',
    });
    expect(created.status).toBe(200);

    const afterWrite = await request(createTestApp()).get('/api/builds/catalog');
    expect(afterWrite.status).toBe(200);
    expect(afterWrite.body.entries).toHaveLength(2);
  });

  it('enforces ownership on PUT/DELETE, rotates share_token across visibility changes, and cascades loadout links', async () => {
    const db = dbState.db!;
    const buildId = insertTestBuild(db, { name: 'Mine', visibility: 'unlisted', shareToken: 'tok-1' });
    const loadoutId = insertTestLoadout(db);
    linkLoadoutBuild(db, loadoutId, buildId, 'warframe');

    auth.signIn('user_other');
    expect(
      (
        await request(createTestApp())
          .put(`/api/builds/${buildId}`)
          .send({ name: 'Hijack', mod_config: minimalModConfig() })
      ).status,
    ).toBe(404);
    expect((await request(createTestApp()).delete(`/api/builds/${buildId}`)).status).toBe(404);

    auth.signIn('user_owner');
    const toPrivate = await request(createTestApp())
      .put(`/api/builds/${buildId}`)
      .send({ name: 'Now Private', visibility: 'private', mod_config: minimalModConfig() });
    expect(toPrivate.status).toBe(200);
    expect(
      (db.prepare('SELECT share_token FROM builds WHERE id = ?').get(buildId) as { share_token: string | null })
        .share_token,
    ).toBeNull();

    const del = await request(createTestApp()).delete(`/api/builds/${buildId}`);
    expect(del.status).toBe(200);
    expect(db.prepare('SELECT 1 FROM loadout_builds WHERE build_id = ?').get(buildId)).toBeUndefined();
  });

  it('hides favorited builds from non-owners if the owner makes them private and gates card.svg with Cache-Control', async () => {
    const db = dbState.db!;
    dbState
      .catalogDb!.prepare(
        'INSERT INTO warframes (unique_name, name, health, shield, armor, power, sprint_speed, mastery_req) VALUES (?, ?, 100, 100, 100, 100, 1.0, 0)',
      )
      .run('/Lotus/Powersuits/Excalibur/Excalibur', 'Excalibur');
    const buildId = insertTestBuild(db, { name: 'Shared Frame', visibility: 'public' });

    auth.signIn('user_other');
    const app = createTestApp();
    expect((await request(app).post(`/api/builds/${buildId}/favorite`)).status).toBe(200);
    const favBefore = await request(app).get('/api/builds/favorites');
    expect(favBefore.body.builds).toHaveLength(1);
    expect(favBefore.body.builds[0]).toMatchObject({ owner_username: 'testuser', owner_deleted: false });
    expect(favBefore.body.builds[0]).not.toHaveProperty('share_token');

    const cardPublic = await request(app).get(`/api/builds/${buildId}/card.svg`);
    expect(cardPublic.status).toBe(200);
    expect(cardPublic.headers['content-type']).toContain('image/svg+xml');
    expect(cardPublic.headers['cache-control']).toBe('public, max-age=300');
    const cardSvg =
      typeof cardPublic.text === 'string' && cardPublic.text.length > 0
        ? cardPublic.text
        : Buffer.isBuffer(cardPublic.body)
          ? cardPublic.body.toString('utf8')
          : String(cardPublic.body);
    expect(cardSvg).toContain('Excalibur');

    // Owner flips build to private -> disappears from non-owner favorites and card.svg returns 404.
    db.prepare("UPDATE builds SET visibility = 'private' WHERE id = ?").run(buildId);
    const favAfter = await request(app).get('/api/builds/favorites');
    expect(favAfter.body.builds).toHaveLength(0);
    expect((await request(app).get(`/api/builds/${buildId}/card.svg`)).status).toBe(404);
  });
});
