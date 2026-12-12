import { SqliteDatabase } from '@dark-avian-labs/server-kit';
import { stubClerkTestEnv, testRouteApp, withTestAuth } from '@dark-avian-labs/server-kit/testing';
import { ensureLocalizedStringsTable } from '@dark-avian-labs/warframe-catalog/server';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { __catalogResponseCacheTest } from '../cache/catalogResponseCache.ts';

const dbState = vi.hoisted(() => ({
  db: null as SqliteDatabase | null,
}));

vi.mock('../db/connection.ts', () => ({
  getCatalogDb: () => {
    if (!dbState.db) throw new Error('Test DB not initialized');
    return dbState.db;
  },
  getUserDb: () => {
    if (!dbState.db) throw new Error('Test DB not initialized');
    return dbState.db;
  },
}));

import { apiRouter } from './api.ts';

const auth = withTestAuth();
const SERRATION = '/Lotus/Upgrades/Mods/Rifle/WeaponDamageAmountMod';
const BRATON = '/Lotus/Weapons/Tenno/Rifle/BratonPrime';
const AEGIS = '/Lotus/Weapons/Tenno/Melee/Shield/AegisPrime';

function seed(db: SqliteDatabase): void {
  db.exec(`
    CREATE TABLE warframes (unique_name TEXT PRIMARY KEY, name TEXT NOT NULL, description TEXT,
      passive_description TEXT, image_path TEXT, product_category TEXT);
    CREATE TABLE weapons (unique_name TEXT PRIMARY KEY, name TEXT NOT NULL, description TEXT,
      image_path TEXT, product_category TEXT, slot INTEGER);
    CREATE TABLE companions (unique_name TEXT PRIMARY KEY, name TEXT NOT NULL, description TEXT,
      image_path TEXT);
    CREATE TABLE mod_sets (unique_name TEXT PRIMARY KEY, num_in_set INTEGER, stats TEXT);
    CREATE TABLE mod_set_members (mod_unique_name TEXT, set_unique_name TEXT);
    CREATE TABLE mods (unique_name TEXT PRIMARY KEY, name TEXT NOT NULL, type TEXT, rarity TEXT,
      mod_set TEXT, description TEXT, image_path TEXT);
    CREATE TABLE armory_users (clerk_user_id TEXT PRIMARY KEY, username TEXT, deleted_at TEXT);
  `);
  ensureLocalizedStringsTable(db);
  db.prepare('INSERT INTO weapons (unique_name, name, product_category) VALUES (?, ?, ?)').run(
    BRATON,
    'Braton Prime',
    'LongGuns',
  );
  db.prepare('INSERT INTO weapons (unique_name, name, product_category) VALUES (?, ?, ?)').run(
    AEGIS,
    'Aegis Prime',
    'Melee',
  );
  db.prepare('INSERT INTO mods (unique_name, name, type, description) VALUES (?, ?, ?, ?)').run(
    SERRATION,
    'Serration',
    'PRIMARY',
    JSON.stringify(['+165% Damage']),
  );
  const loc = db.prepare(
    `INSERT INTO localized_strings (unique_name, locale, name, description) VALUES (?, 'de', ?, ?)`,
  );
  loc.run(SERRATION, 'Einkerbung', JSON.stringify(['+165% Schaden']));
  loc.run(AEGIS, 'Ägis Prime', 'Ein Schild.');
}

describe('bilingual catalog search and display-only German fields', () => {
  beforeEach(() => {
    stubClerkTestEnv();
    __catalogResponseCacheTest.bust();
    dbState.db = new SqliteDatabase(':memory:');
    seed(dbState.db);
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    __catalogResponseCacheTest.bust();
    dbState.db?.close();
    dbState.db = null;
  });

  const app = () => testRouteApp({ auth, locals: { appId: 'armory' }, routes: { '/api': apiRouter } });

  it('/api/search matches English and German names and returns name_de', async () => {
    const english = await request(app()).get('/api/search?q=braton');
    expect(english.body.equipment).toEqual([
      expect.objectContaining({ name: 'Braton Prime', unique_name: BRATON, name_de: null }),
    ]);

    const german = await request(app()).get('/api/search?q=' + encodeURIComponent('Ägis'));
    expect(german.body.equipment).toEqual([
      expect.objectContaining({ name: 'Aegis Prime', unique_name: AEGIS, name_de: 'Ägis Prime' }),
    ]);

    const englishOfTranslated = await request(app()).get('/api/search?q=aegis');
    expect(englishOfTranslated.body.equipment).toEqual([
      expect.objectContaining({ name: 'Aegis Prime', name_de: 'Ägis Prime' }),
    ]);
  });

  it('/api/mods search finds Serration by "Einkerbung" and "Serration", keeping EN fields', async () => {
    for (const q of ['Einkerbung', 'einkerb', 'Serration']) {
      const res = await request(app()).get('/api/mods?search=' + encodeURIComponent(q));
      expect(res.status).toBe(200);
      expect(res.body.items).toEqual([
        expect.objectContaining({
          unique_name: SERRATION,
          name: 'Serration',
          description: JSON.stringify(['+165% Damage']),
          name_de: 'Einkerbung',
          description_de: JSON.stringify(['+165% Schaden']),
        }),
      ]);
    }
  });

  it('catalog lists add name_de/description_de with NULL as the English fallback', async () => {
    const res = await request(app()).get('/api/weapons');
    expect(res.status).toBe(200);
    const byName = Object.fromEntries(
      (res.body.items as Array<{ name: string; name_de: string | null; description_de: string | null }>).map((row) => [
        row.name,
        row,
      ]),
    );
    expect(byName['Aegis Prime']).toMatchObject({ name_de: 'Ägis Prime', description_de: 'Ein Schild.' });
    expect(byName['Braton Prime']).toMatchObject({ name_de: null, description_de: null });
  });
});
