import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { openMemorySqlite, SqliteDatabase } from '@dark-avian-labs/server-kit';
import { afterEach, describe, expect, it } from 'vitest';

import { createWarframeCatalogSchema } from './catalogSchema.ts';
import { hasLocalizedStringsTable, localizedColumnsSql } from './localizedStrings.ts';
import { bindCatalogQueries, processExports } from './queries.ts';

const EXCAL = '/Lotus/Powersuits/Excalibur/Excalibur';
const SLASH = '/Lotus/Powersuits/Excalibur/SlashDashAbility';
const SERRATION = '/Lotus/Upgrades/Mods/Rifle/WeaponDamageAmountMod';
const SPLIT = '/Lotus/Upgrades/Mods/Rifle/WeaponFireIterationsMod';
const ARCANE = '/Lotus/Upgrades/CosmeticEnhancers/Offensive/ArcaneEnergize';

function writeJson(dir: string, name: string, data: unknown): void {
  fs.writeFileSync(path.join(dir, name + '.json'), JSON.stringify(data));
}

function writeEnglishExports(dir: string): void {
  writeJson(dir, 'ExportWarframes_en', {
    ExportWarframes: [
      {
        uniqueName: EXCAL,
        name: 'Excalibur',
        description: 'A balanced fighter.',
        passiveDescription: 'Bonus melee damage.',
        productCategory: 'Suits',
        abilities: [{ abilityUniqueName: SLASH, abilityName: 'Slash Dash', description: 'Dash and slash' }],
      },
    ],
  });
  writeJson(dir, 'ExportUpgrades_en', {
    ExportUpgrades: [
      {
        uniqueName: SERRATION,
        name: 'Serration',
        type: 'PRIMARY',
        compatName: 'RIFLE',
        rarity: 'UNCOMMON',
        levelStats: [{ stats: ['+15% Damage'] }, { stats: ['+30% Damage'] }],
      },
      {
        uniqueName: SPLIT,
        name: 'Split Chamber',
        type: 'PRIMARY',
        compatName: 'RIFLE',
        rarity: 'RARE',
        levelStats: [{ stats: ['+15% Multishot'] }],
      },
    ],
  });
  writeJson(dir, 'ExportRelicArcane_en', {
    ExportRelicArcane: [
      {
        uniqueName: ARCANE,
        name: 'Arcane Energize',
        rarity: 'LEGENDARY',
        levelStats: [{ stats: ['Energy on pickup'] }],
      },
    ],
  });
}

function writeGermanExports(dir: string): void {
  writeJson(dir, 'ExportWarframes_de', {
    ExportWarframes: [
      {
        uniqueName: EXCAL,
        name: 'Excalibur',
        description: 'Ein ausgewogener Kämpfer.',
        passiveDescription: 'Bonus-Nahkampfschaden.',
        abilities: [{ abilityUniqueName: SLASH, abilityName: 'Schlitzsprint', description: 'Sprinten und schlitzen' }],
      },
    ],
  });
  // Split Chamber intentionally missing from the German export.
  writeJson(dir, 'ExportUpgrades_de', {
    ExportUpgrades: [
      {
        uniqueName: SERRATION,
        name: 'Einkerbung',
        levelStats: [{ stats: ['+15% Schaden'] }, { stats: ['+30% Schaden'] }],
      },
    ],
  });
  writeJson(dir, 'ExportRelicArcane_de', {
    ExportRelicArcane: [{ uniqueName: ARCANE, name: 'Arkana-Energisierung', levelStats: [{ stats: ['Energie'] }] }],
  });
}

describe('display-only localized catalog strings', () => {
  let db: SqliteDatabase | null = null;
  let tmpDir: string | null = null;

  afterEach(() => {
    db?.close();
    db = null;
    if (tmpDir) fs.rmSync(tmpDir, { recursive: true, force: true });
    tmpDir = null;
  });

  function setup(withGerman: boolean): SqliteDatabase {
    db = openMemorySqlite();
    createWarframeCatalogSchema(db);
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'wf-loc-'));
    writeEnglishExports(tmpDir);
    if (withGerman) writeGermanExports(tmpDir);
    bindCatalogQueries({
      getDb: () => db!,
      exportsDir: tmpDir,
      saveModAtragraphPaths: () => new Map(),
      restoreModAtragraphPaths: () => {},
    });
    return db;
  }

  it('merges German names/descriptions by uniqueName without altering English columns', () => {
    const englishOnly = setup(false);
    processExports();
    const before = {
      wf: englishOnly.prepare('SELECT * FROM warframes').all(),
      mods: englishOnly.prepare('SELECT * FROM mods ORDER BY unique_name').all(),
      abilities: englishOnly.prepare('SELECT * FROM abilities').all(),
      arcanes: englishOnly.prepare('SELECT * FROM arcanes').all(),
    };
    expect(englishOnly.prepare('SELECT COUNT(*) AS c FROM localized_strings').get()).toEqual({ c: 0 });
    db?.close();
    if (tmpDir) fs.rmSync(tmpDir, { recursive: true, force: true });

    const withGerman = setup(true);
    processExports();
    expect(withGerman.prepare('SELECT * FROM warframes').all()).toEqual(before.wf);
    expect(withGerman.prepare('SELECT * FROM mods ORDER BY unique_name').all()).toEqual(before.mods);
    expect(withGerman.prepare('SELECT * FROM abilities').all()).toEqual(before.abilities);
    expect(withGerman.prepare('SELECT * FROM arcanes').all()).toEqual(before.arcanes);

    const get = (uniqueName: string) =>
      withGerman
        .prepare(
          `SELECT name, description, passive_description FROM localized_strings WHERE unique_name = ? AND locale = 'de'`,
        )
        .get(uniqueName);
    expect(get(EXCAL)).toEqual({
      name: 'Excalibur',
      description: 'Ein ausgewogener Kämpfer.',
      passive_description: 'Bonus-Nahkampfschaden.',
    });
    expect(get(SLASH)).toEqual({
      name: 'Schlitzsprint',
      description: 'Sprinten und schlitzen',
      passive_description: null,
    });
    expect(get(SERRATION)).toEqual({
      name: 'Einkerbung',
      description: JSON.stringify(['+15% Schaden', '+30% Schaden']),
      passive_description: null,
    });
    expect(get(ARCANE)).toMatchObject({ name: 'Arkana-Energisierung' });
    expect(get(SPLIT)).toBeUndefined();
  });

  it('exposes name_de/description_de with NULL fallback for missing translations', () => {
    const catalog = setup(true);
    processExports();
    const rows = catalog
      .prepare(`SELECT mods.name${localizedColumnsSql(catalog, 'mods')} FROM mods ORDER BY name`)
      .all();
    expect(rows).toEqual([
      { name: 'Serration', name_de: 'Einkerbung', description_de: JSON.stringify(['+15% Schaden', '+30% Schaden']) },
      { name: 'Split Chamber', name_de: null, description_de: null },
    ]);
    const wf = catalog
      .prepare(`SELECT warframes.name${localizedColumnsSql(catalog, 'warframes', { passive: true })} FROM warframes`)
      .get();
    expect(wf).toMatchObject({ passive_description_de: 'Bonus-Nahkampfschaden.' });
  });

  it('keeps existing German rows when a German export is missing on a later run', () => {
    const catalog = setup(true);
    processExports();
    fs.rmSync(path.join(tmpDir!, 'ExportUpgrades_de.json'));
    processExports();
    expect(catalog.prepare(`SELECT name FROM localized_strings WHERE unique_name = ?`).get(SERRATION)).toEqual({
      name: 'Einkerbung',
    });
  });

  it('adds the localized_strings table to an existing catalog idempotently', () => {
    db = openMemorySqlite();
    db.exec(`CREATE TABLE warframes (unique_name TEXT PRIMARY KEY, name TEXT NOT NULL);
      INSERT INTO warframes VALUES ('/wf/a', 'Ash');`);
    expect(hasLocalizedStringsTable(db)).toBe(false);
    expect(localizedColumnsSql(db, 'warframes')).toBe('');
    createWarframeCatalogSchema(db);
    createWarframeCatalogSchema(db);
    expect(hasLocalizedStringsTable(db)).toBe(true);
    expect(db.prepare('SELECT name FROM warframes').all()).toEqual([{ name: 'Ash' }]);
    const cols = (db.prepare('PRAGMA table_info(localized_strings)').all() as { name: string }[]).map((c) => c.name);
    expect(cols).toEqual(['unique_name', 'locale', 'name', 'description', 'passive_description']);
  });

  it('rejects unsafe identifiers in the SQL helper', () => {
    db = openMemorySqlite();
    createWarframeCatalogSchema(db);
    expect(() => localizedColumnsSql(db!, 'mods; DROP TABLE mods')).toThrow(/unsafe/);
  });
});
