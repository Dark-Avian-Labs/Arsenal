import { SqliteDatabase } from '@dark-avian-labs/server-kit';
import { ensureLocalizedStringsTable } from '@dark-avian-labs/warframe-catalog/server';
import { describe, expect, it } from 'vitest';

import { ensureWarframeCatalogMasterTable, ensureWarframeCatalogNameDeColumn } from '../games/warframe/db/schema.ts';
import { selectLocalizedExportEntries } from '../import/warframe/pipeline.ts';
import { loadCatalogDisplayNamesDe, syncCatalogNamesDe } from './warframeSync.ts';

describe('display-only German Warframe names in Codex', () => {
  it('maps EN catalog names to German names and writes catalog_rows.item_name_de', () => {
    const catalog = new SqliteDatabase(':memory:');
    catalog.exec(`
      CREATE TABLE warframes (unique_name TEXT PRIMARY KEY, name TEXT);
      CREATE TABLE weapons (unique_name TEXT PRIMARY KEY, name TEXT);
      INSERT INTO warframes VALUES ('/wf/Excalibur', 'Excalibur');
      INSERT INTO weapons VALUES ('/w/Aegis', 'Aegis'), ('/w/Braton', 'Braton');
    `);
    expect(loadCatalogDisplayNamesDe(catalog).size).toBe(0);
    ensureLocalizedStringsTable(catalog);
    catalog.exec(`INSERT INTO localized_strings (unique_name, locale, name) VALUES
      ('/wf/Excalibur', 'de', 'Excalibur'), ('/w/Aegis', 'de', 'Ägis');`);
    const names = loadCatalogDisplayNamesDe(catalog);
    expect(names.get('Aegis')).toBe('Ägis');
    expect(names.has('Braton')).toBe(false);

    const codex = new SqliteDatabase(':memory:');
    ensureWarframeCatalogMasterTable(codex);
    ensureWarframeCatalogNameDeColumn(codex);
    ensureWarframeCatalogNameDeColumn(codex);
    codex.exec(`INSERT INTO catalog_rows (worksheet_name, canonical_key, item_name) VALUES
      ('Melee Weapons', 'aegis', 'Aegis'), ('Primary Weapons', 'braton', 'Braton');`);
    syncCatalogNamesDe(codex, names);
    expect(codex.prepare('SELECT item_name, item_name_de FROM catalog_rows ORDER BY item_name').all()).toEqual([
      { item_name: 'Aegis', item_name_de: 'Ägis' },
      { item_name: 'Braton', item_name_de: null },
    ]);
    catalog.close();
    codex.close();
  });

  it('selects only the localized export categories from the German manifest', () => {
    const entries = [
      'ExportWarframes_de',
      'ExportUpgrades_de',
      'ExportRecipes_de',
      'ExportWeapons_en',
      'ExportSentinels_de',
    ].map((category) => ({ category, fullFilename: category + '.json!abc', hash: 'abc' }));
    expect(selectLocalizedExportEntries(entries, 'de').map((e) => e.category)).toEqual([
      'ExportWarframes_de',
      'ExportUpgrades_de',
      'ExportSentinels_de',
    ]);
  });
});
