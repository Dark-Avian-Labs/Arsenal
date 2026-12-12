import fs from 'node:fs';
import path from 'node:path';

import { openMemorySqlite, SqliteDatabase } from '@dark-avian-labs/server-kit';
import { createWarframeCatalogSchema } from '@dark-avian-labs/warframe-catalog/server';
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({
  dir: '',
  db: null as SqliteDatabase | null,
}));

vi.mock('../config.ts', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../config.ts')>();
  const nodeFs = await import('node:fs');
  const nodeOs = await import('node:os');
  const nodePath = await import('node:path');
  state.dir = nodeFs.mkdtempSync(nodePath.join(nodeOs.tmpdir(), 'armory-codex-catalog-'));
  return {
    ...actual,
    CODEX_WARFRAME_CATALOG_DB_PATH: nodePath.join(state.dir, 'warframe-catalog.db'),
    CODEX_WARFRAME_IMAGES_DIR: nodePath.join(state.dir, 'codex-images'),
    IMAGES_DIR: nodePath.join(state.dir, 'armory-images'),
  };
});

vi.mock('../db/connection.ts', () => ({
  getCatalogDb: () => {
    if (!state.db) throw new Error('Test DB not initialized');
    return state.db;
  },
  getUserDb: () => {
    throw new Error('codexCatalog must not touch builds.db');
  },
  closeAll: () => {},
}));

import { catalogWarframeCount, codexCatalogDbExists, syncCodexWarframeCatalog } from './codexCatalog.ts';

function sourcePath(): string {
  return path.join(state.dir, 'warframe-catalog.db');
}

type SourceOptions = {
  warframes?: Array<[uniqueName: string, name: string]>;
  weapons?: Array<[uniqueName: string, name: string]>;
  abilities?: Array<[uniqueName: string, name: string, warframe: string]>;
  dropTables?: string[];
};

function writeSource({ warframes = [], weapons = [], abilities = [], dropTables = [] }: SourceOptions): void {
  fs.rmSync(sourcePath(), { force: true });
  const db = new SqliteDatabase(sourcePath());
  try {
    createWarframeCatalogSchema(db);
    db.exec('PRAGMA foreign_keys = OFF');
    // The schema helper seeds some derived tables; start every snapshot from known rows.
    db.exec('DELETE FROM codex_modular_weapons');
    for (const table of dropTables) db.exec('DROP TABLE IF EXISTS ' + table);
    const wf = db.prepare('INSERT INTO warframes (unique_name, name, product_category) VALUES (?, ?, ?)');
    for (const [uniqueName, name] of warframes) wf.run(uniqueName, name, 'Suits');
    const wp = db.prepare('INSERT INTO weapons (unique_name, name, product_category) VALUES (?, ?, ?)');
    for (const [uniqueName, name] of weapons) wp.run(uniqueName, name, 'LongGuns');
    const ab = db.prepare('INSERT INTO abilities (unique_name, name, warframe_unique_name) VALUES (?, ?, ?)');
    for (const [uniqueName, name, warframe] of abilities) ab.run(uniqueName, name, warframe);
  } finally {
    db.close();
  }
}

function names(table: string): string[] {
  return (state.db!.prepare('SELECT name FROM ' + table + ' ORDER BY name').all() as { name: string }[]).map(
    (row) => row.name,
  );
}

describe('Armory boot-time Codex catalog sync (syncCodexWarframeCatalog)', () => {
  beforeEach(() => {
    state.db = openMemorySqlite();
    createWarframeCatalogSchema(state.db);
    state.db.exec('DELETE FROM codex_modular_weapons');
    state.db.exec(
      `CREATE TABLE IF NOT EXISTS armory_users (
         clerk_user_id TEXT PRIMARY KEY, username TEXT, deleted_at TEXT
       )`,
    );
  });

  afterEach(() => {
    state.db?.close();
    state.db = null;
    for (const entry of fs.readdirSync(state.dir)) {
      fs.rmSync(path.join(state.dir, entry), { recursive: true, force: true });
    }
  });

  afterAll(() => {
    fs.rmSync(state.dir, { recursive: true, force: true });
  });

  it('throws a 503 error and leaves the Armory catalog alone when the Codex catalog is missing', () => {
    state.db!.prepare('INSERT INTO warframes (unique_name, name) VALUES (?, ?)').run('/wf/Keep', 'Keep');
    expect(codexCatalogDbExists()).toBe(false);
    let thrown: unknown;
    try {
      syncCodexWarframeCatalog();
    } catch (error) {
      thrown = error;
    }
    expect(thrown).toBeInstanceOf(Error);
    expect((thrown as Error).message).toMatch(/Codex Warframe catalog not found/);
    expect((thrown as { status?: number }).status).toBe(503);
    expect(names('warframes')).toEqual(['Keep']);
  });

  it('copies catalog rows into Armory and reports per-table counts', () => {
    writeSource({
      warframes: [
        ['/wf/Excalibur', 'Excalibur'],
        ['/wf/Volt', 'Volt'],
      ],
      weapons: [['/wp/Braton', 'Braton']],
      abilities: [['/ab/SlashDash', 'Slash Dash', '/wf/Excalibur']],
    });
    expect(codexCatalogDbExists()).toBe(true);
    const logs: string[] = [];
    const summary = syncCodexWarframeCatalog({ onLog: (message) => logs.push(message) });

    expect(summary.sourceDb).toBe(sourcePath());
    expect(summary.tables).toMatchObject({ warframes: 2, weapons: 1, abilities: 1, mods: 0 });
    expect(names('warframes')).toEqual(['Excalibur', 'Volt']);
    expect(names('weapons')).toEqual(['Braton']);
    expect(catalogWarframeCount()).toBe(2);
    expect(logs).toContain('Synced warframes: 2 row(s).');
    // Foreign keys are switched back on after the sync.
    expect(state.db!.pragma('foreign_keys', { simple: true })).toBe(1);
  });

  it('replaces stale rows on re-sync, is idempotent, and never touches armory_users', () => {
    state.db!.prepare('INSERT INTO armory_users (clerk_user_id, username) VALUES (?, ?)').run('user_1', 'tenno');
    writeSource({
      warframes: [
        ['/wf/Excalibur', 'Excalibur'],
        ['/wf/Volt', 'Volt'],
      ],
    });
    syncCodexWarframeCatalog();
    expect(names('warframes')).toEqual(['Excalibur', 'Volt']);

    writeSource({
      warframes: [
        ['/wf/Excalibur', 'Excalibur Umbra'],
        ['/wf/Mag', 'Mag'],
      ],
    });
    const first = syncCodexWarframeCatalog();
    const afterFirst = state.db!.prepare('SELECT unique_name, name FROM warframes ORDER BY unique_name').all();
    const second = syncCodexWarframeCatalog();
    const afterSecond = state.db!.prepare('SELECT unique_name, name FROM warframes ORDER BY unique_name').all();

    expect(afterFirst).toEqual([
      { unique_name: '/wf/Excalibur', name: 'Excalibur Umbra' },
      { unique_name: '/wf/Mag', name: 'Mag' },
    ]);
    expect(afterSecond).toEqual(afterFirst);
    expect(second.tables).toEqual(first.tables);
    expect(state.db!.prepare('SELECT username FROM armory_users').all()).toEqual([{ username: 'tenno' }]);
  });

  it('syncs an empty but valid catalog to empty tables', () => {
    state.db!.prepare('INSERT INTO warframes (unique_name, name) VALUES (?, ?)').run('/wf/Old', 'Old');
    writeSource({});
    const summary = syncCodexWarframeCatalog();
    expect(summary.tables.warframes).toBe(0);
    expect(catalogWarframeCount()).toBe(0);
  });

  it('copies only overlapping columns when the Codex schema has extra or missing columns', () => {
    writeSource({ warframes: [['/wf/Excalibur', 'Excalibur']] });
    const source = new SqliteDatabase(sourcePath());
    source.exec('ALTER TABLE warframes ADD COLUMN codex_only_column TEXT');
    source.prepare('UPDATE warframes SET codex_only_column = ?, health = ?').run('ignored', 370);
    source.close();

    const summary = syncCodexWarframeCatalog();
    expect(summary.tables.warframes).toBe(1);
    expect(state.db!.prepare('SELECT name, health FROM warframes').get()).toEqual({ name: 'Excalibur', health: 370 });
  });

  it('rolls back the whole sync when the Codex catalog has foreign key violations', () => {
    state.db!.prepare('INSERT INTO warframes (unique_name, name) VALUES (?, ?)').run('/wf/Keep', 'Keep');
    writeSource({
      warframes: [['/wf/Excalibur', 'Excalibur']],
      abilities: [['/ab/Orphan', 'Orphan', '/wf/DoesNotExist']],
    });
    const errors: string[] = [];
    expect(() =>
      syncCodexWarframeCatalog({
        onLog: (message, level) => {
          if (level === 'error') errors.push(message);
        },
      }),
    ).toThrow(/foreign key violation/);
    expect(errors.some((message) => message.includes('abilities'))).toBe(true);
    expect(names('warframes')).toEqual(['Keep']);
    expect(names('abilities')).toEqual([]);
    expect(state.db!.pragma('foreign_keys', { simple: true })).toBe(1);
  });

  it('copies changed images and skips ones that are already up to date', () => {
    writeSource({ warframes: [['/wf/Excalibur', 'Excalibur']] });
    const codexImages = path.join(state.dir, 'codex-images');
    fs.mkdirSync(path.join(codexImages, 'warframes'), { recursive: true });
    fs.writeFileSync(path.join(codexImages, 'warframes', 'excalibur.png'), 'png-bytes');

    const first = syncCodexWarframeCatalog();
    expect(first.imagesCopied).toBe(1);
    expect(fs.readFileSync(path.join(state.dir, 'armory-images', 'warframes', 'excalibur.png'), 'utf8')).toBe(
      'png-bytes',
    );

    const second = syncCodexWarframeCatalog();
    expect(second).toMatchObject({ imagesCopied: 0, imagesSkipped: 1 });
  });

  it('returns 0 from catalogWarframeCount when the warframes table does not exist', () => {
    const empty = openMemorySqlite();
    try {
      expect(catalogWarframeCount(empty)).toBe(0);
    } finally {
      empty.close();
    }
  });
});
