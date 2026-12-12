import fs from 'node:fs';
import path from 'node:path';

import { openMemorySqlite, SqliteDatabase } from '@dark-avian-labs/server-kit';
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createAppSchema } from '../db/appDb.ts';

const state = vi.hoisted(() => ({
  dir: '',
  db: null as SqliteDatabase | null,
}));

vi.mock('../config.ts', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../config.ts')>();
  const nodeFs = await import('node:fs');
  const nodeOs = await import('node:os');
  const nodePath = await import('node:path');
  state.dir = nodeFs.mkdtempSync(nodePath.join(nodeOs.tmpdir(), 'outfitter-codex-catalog-'));
  return {
    ...actual,
    CODEX_WOR_DB_PATH: nodePath.join(state.dir, 'wor-catalog.db'),
    CODEX_WOR_IMAGES_DIR: nodePath.join(state.dir, 'images'),
    HERO_IMAGES_DIR: nodePath.join(state.dir, 'images'),
  };
});

vi.mock('../db/appDb.ts', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../db/appDb.ts')>();
  return {
    ...actual,
    getAppDb: () => {
      if (!state.db) throw new Error('Test DB not initialized');
      return state.db;
    },
  };
});

import { importCodexCatalog } from './codexCatalog.ts';

type Hero = {
  slug: string;
  name: string;
  portrait_path?: string | null;
  base_hp?: number | null;
  base_atk?: number | null;
  display_order?: number;
};
type Artifact = { slug: string; name: string; class?: string | null; portrait_path?: string | null };

function sourcePath(): string {
  return path.join(state.dir, 'wor-catalog.db');
}

function writeSource(heroes: Hero[], artifacts: Artifact[] | null = []): void {
  fs.rmSync(sourcePath(), { force: true });
  const db = new SqliteDatabase(sourcePath());
  try {
    db.exec(`
      CREATE TABLE catalog_heroes (
        slug TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        class TEXT NOT NULL DEFAULT 'fighter',
        faction TEXT NOT NULL DEFAULT 'watchguard',
        rarity TEXT NOT NULL DEFAULT 'legendary',
        star_rating INTEGER NOT NULL DEFAULT 5,
        portrait_path TEXT,
        base_hp INTEGER,
        base_atk INTEGER,
        base_def INTEGER,
        display_order INTEGER NOT NULL DEFAULT 0
      );
    `);
    const insertHero = db.prepare(
      'INSERT INTO catalog_heroes (slug, name, portrait_path, base_hp, base_atk, base_def, display_order) VALUES (?, ?, ?, ?, ?, ?, ?)',
    );
    for (const hero of heroes) {
      insertHero.run(
        hero.slug,
        hero.name,
        hero.portrait_path ?? null,
        hero.base_hp === undefined ? 10000 : hero.base_hp,
        hero.base_atk === undefined ? 3000 : hero.base_atk,
        800,
        hero.display_order ?? 0,
      );
    }
    if (artifacts) {
      db.exec(`
        CREATE TABLE catalog_artifacts (
          slug TEXT PRIMARY KEY,
          name TEXT NOT NULL,
          class TEXT,
          rarity TEXT NOT NULL DEFAULT 'mythic',
          star_rating INTEGER NOT NULL DEFAULT 5,
          exclusive_hero_slug TEXT,
          is_universal INTEGER NOT NULL DEFAULT 1,
          portrait_path TEXT
        );
      `);
      const insertArtifact = db.prepare(
        'INSERT INTO catalog_artifacts (slug, name, class, portrait_path) VALUES (?, ?, ?, ?)',
      );
      for (const artifact of artifacts) {
        insertArtifact.run(artifact.slug, artifact.name, artifact.class ?? null, artifact.portrait_path ?? null);
      }
    }
  } finally {
    db.close();
  }
}

function writePortrait(relative: string, contents = 'png'): void {
  const file = path.join(state.dir, 'images', relative);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, contents);
}

function heroes() {
  return state
    .db!.prepare(
      'SELECT slug, name, portrait_path, base_hp, base_atk, base_atk_interval FROM catalog_heroes ORDER BY slug',
    )
    .all();
}

describe('Outfitter boot-time Codex WoR catalog import (importCodexCatalog)', () => {
  beforeEach(() => {
    state.db = openMemorySqlite();
    createAppSchema(state.db);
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

  it('throws a 503 error and writes nothing when the Codex WoR database is missing', () => {
    let thrown: unknown;
    try {
      importCodexCatalog();
    } catch (error) {
      thrown = error;
    }
    expect((thrown as Error).message).toMatch(/Codex WoR database not found/);
    expect((thrown as { status?: number }).status).toBe(503);
    expect(heroes()).toEqual([]);
  });

  it('imports heroes and artifacts, defaulting missing stats and counting them', () => {
    writePortrait('heroes/ezio.png');
    writeSource(
      [
        { slug: 'ezio', name: 'Ezio', portrait_path: '/wor-images/heroes/ezio.png' },
        { slug: 'silas', name: 'Silas', base_hp: null, base_atk: null, display_order: 1 },
      ],
      [
        { slug: 'golden-scarab', name: 'Golden Scarab', class: '  ' },
        { slug: 'warbow', name: 'Warbow', class: 'marksman' },
      ],
    );
    const summary = importCodexCatalog();
    expect(summary).toEqual({ heroes: 2, artifacts: 2, portraitsCopied: 0, missingStats: 1 });
    expect(heroes()).toEqual([
      {
        slug: 'ezio',
        name: 'Ezio',
        portrait_path: '/hero-images/heroes/ezio.png',
        base_hp: 10000,
        base_atk: 3000,
        base_atk_interval: 1,
      },
      { slug: 'silas', name: 'Silas', portrait_path: null, base_hp: 0, base_atk: 0, base_atk_interval: 1 },
    ]);
    expect(state.db!.prepare('SELECT slug, class, is_universal FROM catalog_artifacts ORDER BY slug').all()).toEqual([
      { slug: 'golden-scarab', class: null, is_universal: 1 },
      { slug: 'warbow', class: 'marksman', is_universal: 1 },
    ]);
  });

  it('re-import updates rows in place, is idempotent, and keeps account data that references them', () => {
    writeSource([{ slug: 'ezio', name: 'Ezio' }], [{ slug: 'warbow', name: 'Warbow' }]);
    importCodexCatalog();
    const accountId = Number(
      state
        .db!.prepare(`INSERT INTO game_accounts (clerk_user_id, account_name, is_active) VALUES ('u1', 'Main', 1)`)
        .run().lastInsertRowid,
    );
    state
      .db!.prepare('INSERT INTO account_hero_stats (account_id, hero_slug, hp, atk) VALUES (?, ?, ?, ?)')
      .run(accountId, 'ezio', 12345, 4321);

    writeSource([{ slug: 'ezio', name: 'Ezio Auditore', base_hp: 11000 }], [{ slug: 'warbow', name: 'Warbow Prime' }]);
    const first = importCodexCatalog();
    const snapshot = heroes();
    const second = importCodexCatalog();

    expect(first).toEqual(second);
    expect(heroes()).toEqual(snapshot);
    expect(snapshot).toEqual([expect.objectContaining({ slug: 'ezio', name: 'Ezio Auditore', base_hp: 11000 })]);
    expect(state.db!.prepare('SELECT name FROM catalog_artifacts').all()).toEqual([{ name: 'Warbow Prime' }]);
    expect(state.db!.prepare('SELECT hp, atk FROM account_hero_stats WHERE account_id = ?').get(accountId)).toEqual({
      hp: 12345,
      atk: 4321,
    });
  });

  it('keeps heroes that disappear from Codex so saved account rows stay valid', () => {
    writeSource([
      { slug: 'ezio', name: 'Ezio' },
      { slug: 'silas', name: 'Silas' },
    ]);
    importCodexCatalog();
    writeSource([{ slug: 'ezio', name: 'Ezio' }]);
    expect(importCodexCatalog().heroes).toBe(1);
    expect((heroes() as { slug: string }[]).map((row) => row.slug)).toEqual(['ezio', 'silas']);
  });

  it('keeps an existing portrait when the Codex row loses its portrait path', () => {
    writePortrait('heroes/ezio.png');
    writeSource([{ slug: 'ezio', name: 'Ezio', portrait_path: '/wor-images/heroes/ezio.png' }]);
    importCodexCatalog();
    writeSource([{ slug: 'ezio', name: 'Ezio', portrait_path: null }]);
    importCodexCatalog();
    expect(heroes()).toEqual([expect.objectContaining({ portrait_path: '/hero-images/heroes/ezio.png' })]);
  });

  it('ignores portrait paths that escape the images directory', () => {
    writeSource([
      { slug: 'ezio', name: 'Ezio', portrait_path: '/wor-images/../../etc/passwd' },
      { slug: 'silas', name: 'Silas', portrait_path: '/absolute/path.png' },
    ]);
    importCodexCatalog();
    expect((heroes() as { portrait_path: string | null }[]).map((row) => row.portrait_path)).toEqual([null, null]);
  });

  it('imports heroes when the Codex catalog has no artifacts table', () => {
    writeSource([{ slug: 'ezio', name: 'Ezio' }], null);
    expect(importCodexCatalog()).toMatchObject({ heroes: 1, artifacts: 0 });
    expect(state.db!.prepare('SELECT COUNT(*) AS n FROM catalog_artifacts').get()).toEqual({ n: 0 });
  });

  it('accepts an empty Codex catalog without deleting what is already imported', () => {
    writeSource([{ slug: 'ezio', name: 'Ezio' }]);
    importCodexCatalog();
    writeSource([], []);
    expect(importCodexCatalog()).toEqual({ heroes: 0, artifacts: 0, portraitsCopied: 0, missingStats: 0 });
    expect(heroes()).toHaveLength(1);
  });

  it('refuses a Codex catalog whose heroes table has no name column and writes nothing', () => {
    const db = new SqliteDatabase(sourcePath());
    db.exec('CREATE TABLE catalog_heroes (slug TEXT PRIMARY KEY, title TEXT)');
    db.prepare('INSERT INTO catalog_heroes (slug, title) VALUES (?, ?)').run('ezio', 'Ezio');
    db.close();
    expect(() => importCodexCatalog()).toThrow(/missing slug\/name/);
    expect(heroes()).toEqual([]);
  });
});
