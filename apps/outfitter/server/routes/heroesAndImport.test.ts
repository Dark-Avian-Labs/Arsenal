import type { SqliteDatabase } from '@dark-avian-labs/server-kit';
import {
  memorySqliteApp,
  stubClerkTestEnv,
  withTestAuth,
  type MemorySqliteApp,
} from '@dark-avian-labs/server-kit/testing';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const dbState = vi.hoisted(() => ({
  db: null as SqliteDatabase | null,
}));

vi.mock('../db/appDb.ts', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../db/appDb.ts')>();
  return {
    ...actual,
    getAppDb: () => dbState.db!,
  };
});

import { createAppSchema } from '../db/appDb.ts';
import * as q from '../db/queries.ts';
import { heroesRouter } from './heroes.ts';
import { importRouter } from './import.ts';

const auth = withTestAuth({ userId: 'u1' });

let harness: MemorySqliteApp;

describe('Outfitter hero stats & import routes', () => {
  let accountId: number;

  beforeEach(() => {
    stubClerkTestEnv();
    harness = memorySqliteApp({
      auth,
      routes: { '/api/heroes': heroesRouter, '/api/import': importRouter },
      schema: createAppSchema,
    });
    dbState.db = harness.db;
    accountId = Number(
      dbState.db
        .prepare(`INSERT INTO game_accounts (clerk_user_id, account_name, is_active) VALUES ('u1', 'main', 1)`)
        .run().lastInsertRowid,
    );
    dbState.db
      .prepare(
        `INSERT INTO catalog_heroes (slug, name, class, faction, rarity, star_rating, base_hp, base_atk, base_def)
         VALUES ('silas', 'Silas', 'marksman', 'piercers', 'legendary', 5, 10000, 3000, 800)`,
      )
      .run();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    harness.close();
    dbState.db = null;
  });

  it('PATCH /api/heroes/:slug/stats rejects null/empty coercions to 0 and saves valid numbers', async () => {
    const { app } = harness;

    // null or empty string must NOT coerce to 0 via Number(null) === 0
    const nullRes = await request(app)
      .patch('/api/heroes/silas/stats')
      .send({ hp: null, atk: 3200, def: 800, atk_interval: 2.5, rr_auto: 10, rr_attack: 8, rr_attacked: 5 });
    expect(nullRes.status).toBe(400);

    const emptyRes = await request(app)
      .patch('/api/heroes/silas/stats')
      .send({ hp: 10500, atk: '', def: 800, atk_interval: 2.5, rr_auto: 10, rr_attack: 8, rr_attacked: 5 });
    expect(emptyRes.status).toBe(400);

    const ok = await request(app)
      .patch('/api/heroes/silas/stats')
      .send({ hp: 10500, atk: 3200, def: 850, atk_interval: 2.4, rr_auto: 11, rr_attack: 9, rr_attacked: 6 })
      .expect(200);
    expect(ok.body.hero).toMatchObject({ slug: 'silas', hp: 10500, atk: 3200, def: 850 });
  });

  it.each(['sync', 'restore'])('keeps only matching game IDs shortlisted after %s', async (mode) => {
    const row = {
      uid: 81,
      level: 16,
      slot: 'weapon',
      suit_name: 'Life Force',
      main_stat: 'atk',
      main_value: 960,
      main_bonus: 0,
      sub_stats: [
        { stat: 'hp', value: 100 },
        { stat: 'def', value: 40 },
        { stat: 'atkSpd', value: 10 },
        { stat: 'critRate', value: 22 },
      ],
    };
    const run = (gear: unknown[]) =>
      request(harness.app)
        .post('/api/import')
        .send({ file: { gear, artifacts: [] }, gear_mode: mode, artifact_mode: 'skip' })
        .expect(200);
    await run([row]);
    const db = dbState.db!;
    const original = q.listGear(db, accountId)[0];
    const plan = JSON.stringify({
      tool: 'refining_crystal',
      stat: 'critRate',
      replacement: null,
      set: null,
      rolls: { critRate: 27 },
    });
    q.saveWorkshopPlan(db, accountId, original.id, plan);
    await run([
      { ...row, uid: 82 },
      { ...row, main_value: 995 },
    ]);
    const pieces = q.listGear(db, accountId);
    expect(pieces.find((g) => g.game_uid === '81')).toMatchObject({ workshop_plan: plan, main_value: 995 });
    expect(pieces.find((g) => g.game_uid === '82')?.workshop_plan).toBeNull();
  });
  it('POST /api/import/preview and POST /api/import respect delete_missing guard when gear_plus_16_only is true', async () => {
    const { app } = harness;
    // Seed one imported piece (with game_uid) and one manual piece (no game_uid)
    q.insertGear(dbState.db!, accountId, {
      slot: 'weapon',
      set_key: 'calamity',
      prefix: 'none',
      main_stat: 'atk',
      main_value: 1056,
      main_bonus: 0,
      substats: [],
      exclusive_hero_slug: null,
      exclusive_faction: null,
      game_uid: 'game-uid-1',
    });
    q.insertGear(dbState.db!, accountId, {
      slot: 'armor',
      set_key: 'calamity',
      prefix: 'none',
      main_stat: 'hp',
      main_value: 3000,
      main_bonus: 0,
      substats: [],
      exclusive_hero_slug: null,
      exclusive_faction: null,
    });

    const emptyFile = { gear: [], artifacts: [] };

    const previewPlus16 = await request(app)
      .post('/api/import/preview')
      .send({ file: emptyFile, gear_mode: 'sync', artifact_mode: 'skip', gear_plus_16_only: true })
      .expect(200);
    expect(previewPlus16.body.gear.missing).toHaveLength(0);

    const previewAll = await request(app)
      .post('/api/import/preview')
      .send({ file: emptyFile, gear_mode: 'sync', artifact_mode: 'skip', gear_plus_16_only: false })
      .expect(200);
    expect(previewAll.body.gear.missing).toHaveLength(2);

    // With gear_plus_16_only: true, delete_missing: true MUST NOT delete stash pieces!
    const syncGuarded = await request(app)
      .post('/api/import')
      .send({
        file: emptyFile,
        gear_mode: 'sync',
        artifact_mode: 'skip',
        gear_plus_16_only: true,
        delete_missing: true,
      })
      .expect(200);
    expect(syncGuarded.body.gear).toBe(2);

    // With gear_plus_16_only: false and delete_missing: true, missing stash pieces ARE deleted.
    const syncDeleted = await request(app)
      .post('/api/import')
      .send({
        file: emptyFile,
        gear_mode: 'sync',
        artifact_mode: 'skip',
        gear_plus_16_only: false,
        delete_missing: true,
      })
      .expect(200);
    expect(syncDeleted.body.gear).toBe(0);
  });
});
