import type { SqliteDatabase } from '@dark-avian-labs/server-kit';
import { stubClerkTestEnv, testRouteApp, withTestAuth } from '@dark-avian-labs/server-kit/testing';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createMemoryUserDb, insertTestBuild, insertTestLoadout, linkLoadoutBuild } from '../testing/memoryUserDb.ts';
import { MAX_LOADOUTS_PER_USER, MAX_NAME_LENGTH } from './apiShared.ts';

const dbState = vi.hoisted(() => ({
  db: null as SqliteDatabase | null,
}));

vi.mock('../db/connection.ts', () => ({
  getUserDb: () => {
    if (!dbState.db) throw new Error('Test DB not initialized');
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
  return testRouteApp({ auth, routes: { '/api': apiRouter } });
}

describe('loadouts API routes', () => {
  beforeEach(() => {
    auth.signOut();
    dbState.db?.close();
    dbState.db = createMemoryUserDb();
  });

  afterEach(() => {
    dbState.db?.close();
    dbState.db = null;
  });

  it('rejects loadout create with an empty name', async () => {
    auth.signIn('user_owner');
    const res = await request(createTestApp()).post('/api/loadouts').send({ name: '   ' });
    expect(res.status).toBe(400);
    expect(res.body.error).toBe('Invalid name');
  });

  it('rejects loadout updates whose name exceeds MAX_NAME_LENGTH', async () => {
    insertTestLoadout(dbState.db!);
    auth.signIn('user_owner');
    const res = await request(createTestApp())
      .put('/api/loadouts/1')
      .send({ name: 'x'.repeat(MAX_NAME_LENGTH + 1) });
    expect(res.status).toBe(400);
    expect(res.body.error).toBe('Invalid name');
  });

  it('rejects loadout updates with no writable fields', async () => {
    insertTestLoadout(dbState.db!);
    auth.signIn('user_owner');
    const res = await request(createTestApp()).put('/api/loadouts/1').send({});
    expect(res.status).toBe(400);
    expect(res.body.error).toBe('Provide at least name, visibility, or description');
  });

  it('rejects create when the per-user loadout cap is reached', async () => {
    dbState.db!.transaction(() => {
      for (let i = 0; i < MAX_LOADOUTS_PER_USER; i += 1) {
        insertTestLoadout(dbState.db!, { name: `Loadout ${i}` });
      }
    })();
    auth.signIn('user_owner');
    const res = await request(createTestApp()).post('/api/loadouts').send({ name: 'Overflow' });
    expect(res.status).toBe(403);
    expect(res.body.error).toBe(`Loadout limit reached (max ${MAX_LOADOUTS_PER_USER} per user)`);
  });

  it('hides private loadouts from non-owners with 404', async () => {
    insertTestLoadout(dbState.db!, { visibility: 'private' });
    auth.signIn('user_other');
    const res = await request(createTestApp()).get('/api/loadouts/1');
    expect(res.status).toBe(404);
    expect(res.body.error).toBe('Loadout not found');
  });

  it('refuses public visibility while a linked build is private', async () => {
    const loadoutId = insertTestLoadout(dbState.db!);
    const buildId = insertTestBuild(dbState.db!, { visibility: 'private' });
    linkLoadoutBuild(dbState.db!, loadoutId, buildId);
    auth.signIn('user_owner');
    const res = await request(createTestApp()).put('/api/loadouts/1').send({ visibility: 'public' });
    expect(res.status).toBe(400);
    expect(res.body.error).toBe(
      'Every build in this loadout must be public or unlisted before the loadout can be public or unlisted.',
    );
  });

  it('allows public visibility when every linked build is public or unlisted', async () => {
    const loadoutId = insertTestLoadout(dbState.db!);
    const publicId = insertTestBuild(dbState.db!, { name: 'Public', visibility: 'public' });
    const unlistedId = insertTestBuild(dbState.db!, {
      name: 'Unlisted',
      visibility: 'unlisted',
      shareToken: 'build-token',
      equipmentUniqueName: '/Lotus/Weapons/Tenno/Rifle/Rifle',
    });
    linkLoadoutBuild(dbState.db!, loadoutId, publicId, 'warframe');
    linkLoadoutBuild(dbState.db!, loadoutId, unlistedId, 'primary');
    auth.signIn('user_owner');
    const res = await request(createTestApp()).put('/api/loadouts/1').send({ visibility: 'public' });
    expect(res.status).toBe(200);
    expect(res.body.visibility).toBe('public');
  });

  it('lets an unlisted loadout token reveal the owner public and unlisted builds', async () => {
    const loadoutId = insertTestLoadout(dbState.db!, {
      visibility: 'unlisted',
      shareToken: 'loadout-token',
    });
    const publicId = insertTestBuild(dbState.db!, { name: 'Public Frame', visibility: 'public' });
    const unlistedId = insertTestBuild(dbState.db!, {
      name: 'Unlisted Rifle',
      visibility: 'unlisted',
      shareToken: 'build-only-token',
      equipmentType: 'primary',
      equipmentUniqueName: '/Lotus/Weapons/Tenno/Rifle/Rifle',
    });
    const privateId = insertTestBuild(dbState.db!, {
      name: 'Private Melee',
      visibility: 'private',
      equipmentType: 'melee',
      equipmentUniqueName: '/Lotus/Weapons/Tenno/Melee/Sword',
    });
    linkLoadoutBuild(dbState.db!, loadoutId, publicId, 'warframe');
    linkLoadoutBuild(dbState.db!, loadoutId, unlistedId, 'primary');
    linkLoadoutBuild(dbState.db!, loadoutId, privateId, 'melee');

    auth.signIn('user_other');
    const denied = await request(createTestApp()).get('/api/loadouts/1');
    expect(denied.status).toBe(404);

    const allowed = await request(createTestApp()).get('/api/loadouts/1?token=loadout-token');
    expect(allowed.status).toBe(200);
    const names = (allowed.body.loadout.builds as Array<{ build: { name: string } }>).map((row) => row.build.name);
    expect(names).toEqual(expect.arrayContaining(['Public Frame', 'Unlisted Rifle']));
    expect(names).toHaveLength(2);
    expect(allowed.body.loadout.share_token).toBeUndefined();
  });

  it('publishes loadout + builds atomically, rejects linking another user build, and enforces owner-only copy/delete', async () => {
    const db = dbState.db!;
    const loadoutId = insertTestLoadout(db, { visibility: 'private' });
    const ownBuild = insertTestBuild(db, { visibility: 'private', clerkUserId: 'user_owner' });
    const otherBuild = insertTestBuild(db, { visibility: 'public', clerkUserId: 'user_other' });

    auth.signIn('user_owner');
    const app = createTestApp();

    // Reject linking a build owned by someone else.
    const badLink = await request(app)
      .post(`/api/loadouts/${loadoutId}/builds`)
      .send({ build_id: otherBuild, slot_type: 'primary' });
    expect(badLink.status).toBe(404);

    // Link own private build and publish atomically.
    const okLink = await request(app)
      .post(`/api/loadouts/${loadoutId}/builds`)
      .send({ build_id: ownBuild, slot_type: 'warframe' });
    expect(okLink.status).toBe(200);

    const published = await request(app).post(`/api/loadouts/${loadoutId}/publish`).send({ visibility: 'public' });
    expect(published.status).toBe(200);
    expect(
      (db.prepare('SELECT visibility FROM builds WHERE id = ?').get(ownBuild) as { visibility: string }).visibility,
    ).toBe('public');

    // Non-owner cannot delete; owner can copy as private and delete.
    auth.signIn('user_other');
    expect((await request(app).delete(`/api/loadouts/${loadoutId}`)).status).toBe(404);

    auth.signIn('user_owner');
    const copied = await request(app).post(`/api/loadouts/${loadoutId}/copy`);
    expect(copied.status).toBe(200);
    expect(copied.body.id).not.toBe(loadoutId);

    expect((await request(app).delete(`/api/loadouts/${loadoutId}`)).status).toBe(200);
  });

  it('returns 404 when copying a loadout the caller cannot read, and 403 when they can read it but do not own it', async () => {
    const db = dbState.db!;
    const privateId = insertTestLoadout(db, { visibility: 'private' });
    const publicId = insertTestLoadout(db, { name: 'Public', visibility: 'public' });
    auth.signIn('user_other');
    const app = createTestApp();

    const hidden = await request(app).post(`/api/loadouts/${privateId}/copy`);
    expect(hidden.status).toBe(404);
    expect(hidden.body.error).toBe('Loadout not found');

    const readable = await request(app).post(`/api/loadouts/${publicId}/copy`);
    expect(readable.status).toBe(403);
    expect(readable.body.error).toBe('Forbidden');
    expect(db.prepare('SELECT COUNT(*) AS c FROM loadouts').get()).toEqual({ c: 2 });
  });

  it('refuses to copy a loadout that links a build the owner does not own', async () => {
    const db = dbState.db!;
    const loadoutId = insertTestLoadout(db, { visibility: 'private' });
    const otherBuild = insertTestBuild(db, {
      name: 'Secret',
      visibility: 'private',
      clerkUserId: 'user_other',
    });
    linkLoadoutBuild(db, loadoutId, otherBuild);
    auth.signIn('user_owner');

    const res = await request(createTestApp()).post(`/api/loadouts/${loadoutId}/copy`);
    expect(res.status).toBe(400);
    expect(res.body.error).toBe(
      'This loadout references a build you do not own; remove it or copy the build before copying this loadout.',
    );
    expect(db.prepare('SELECT COUNT(*) AS c FROM loadouts').get()).toEqual({ c: 1 });
    expect(db.prepare("SELECT COUNT(*) AS c FROM builds WHERE clerk_user_id = 'user_owner'").get()).toEqual({
      c: 0,
    });
  });

  it('swaps only the selected slot and rejects stale choices without changing either build', async () => {
    const db = dbState.db!;
    const app = createTestApp();
    auth.signIn('user_owner');
    const id = insertTestLoadout(db);
    const original = insertTestBuild(db);
    const replacement = insertTestBuild(db);
    const sibling = insertTestLoadout(db);
    linkLoadoutBuild(db, id, original);
    linkLoadoutBuild(db, sibling, original);
    const swap = (expected: string | null) =>
      request(app).post(`/api/loadouts/${id}/builds`).send({
        slot_type: 'warframe',
        build_id: replacement,
        expected_build_id: expected,
      });
    await swap(null).expect(409);
    await swap(String(original)).expect(200);
    await swap(String(original)).expect(409);
    await request(app).delete(`/api/loadouts/${id}/builds/warframe?expected_build_id=${original}`).expect(409);
    expect(db.prepare('SELECT build_id FROM loadout_builds ORDER BY loadout_id').all()).toEqual([
      { build_id: replacement },
      { build_id: original },
    ]);
  });

  it('refuses to link a private build onto a public or unlisted loadout', async () => {
    const db = dbState.db!;
    const publicId = insertTestLoadout(db, { visibility: 'public' });
    const unlistedId = insertTestLoadout(db, {
      name: 'Unlisted',
      visibility: 'unlisted',
      shareToken: 'loadout-token',
    });
    const privateBuild = insertTestBuild(db, { visibility: 'private' });
    const publicBuild = insertTestBuild(db, { name: 'Public', visibility: 'public' });
    auth.signIn('user_owner');
    const app = createTestApp();

    const blocked = await request(app)
      .post(`/api/loadouts/${publicId}/builds`)
      .send({ build_id: privateBuild, slot_type: 'warframe' });
    expect(blocked.status).toBe(400);
    expect(blocked.body.error).toBe(
      'Every build in this loadout must be public or unlisted before the loadout can be public or unlisted.',
    );

    const blockedUnlisted = await request(app)
      .post(`/api/loadouts/${unlistedId}/builds`)
      .send({ build_id: privateBuild, slot_type: 'primary' });
    expect(blockedUnlisted.status).toBe(400);

    const allowed = await request(app)
      .post(`/api/loadouts/${publicId}/builds`)
      .send({ build_id: publicBuild, slot_type: 'warframe' });
    expect(allowed.status).toBe(200);
    expect(db.prepare('SELECT build_id FROM loadout_builds WHERE loadout_id = ?').all(publicId)).toEqual([
      { build_id: publicBuild },
    ]);
  });
});
