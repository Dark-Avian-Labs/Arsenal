import { SqliteDatabase } from '@dark-avian-labs/server-kit';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { createSchema as createWorSchema } from '../../games/wor/db/schema.ts';
import { ensureWorImportTables } from '../../games/wor/db/schema.ts';
import { describeWithSqlite } from '../../testing/describeWithSqlite.ts';
import { createTempDbDir, removeTempDbDir } from '../../testing/sqliteTestHarness.ts';

const dbState = vi.hoisted(() => ({
  db: null as SqliteDatabase | null,
}));

vi.mock('../../games/wor/index.ts', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../games/wor/index.ts')>();
  return {
    ...actual,
    getWorDb: () => {
      if (!dbState.db) throw new Error('Test DB not initialized');
      return dbState.db;
    },
    getWorCatalogDb: () => {
      if (!dbState.db) throw new Error('Test DB not initialized');
      return dbState.db;
    },
  };
});

import {
  isWorImportLeaseHeld,
  recoverWorImportLeaseOnStartup,
  requireWorImportLease,
  tryAcquireWorImportLease,
  WorImportLeaseLostError,
} from './importLease.ts';
import { applyWorCatalogMutation } from './startupPipeline.ts';

describeWithSqlite('WoR import lease', () => {
  let tmpDir: string;

  beforeEach(() => {
    const paths = createTempDbDir('wor-import-lease-');
    tmpDir = paths.tmpDir;
    dbState.db = new SqliteDatabase(paths.dbPath);
    createWorSchema(dbState.db);
    ensureWorImportTables(dbState.db);
  });

  afterEach(() => {
    dbState.db?.close();
    dbState.db = null;
    removeTempDbDir(tmpDir);
  });

  it('clears a leftover lease and fails the interrupted run on startup', () => {
    const db = dbState.db!;
    const runId = Number(db.prepare(`INSERT INTO import_runs (status) VALUES ('running')`).run().lastInsertRowid);
    expect(tryAcquireWorImportLease(db, runId)).toBeTruthy();

    recoverWorImportLeaseOnStartup(db);

    expect(isWorImportLeaseHeld(db)).toBe(false);
    const row = db.prepare('SELECT status, error FROM import_runs WHERE id = ?').get(runId) as {
      status: string;
      error: string | null;
    };
    expect(row.status).toBe('failed');
    expect(row.error).toMatch(/Interrupted/);
  });

  it('aborts catalog mutation once the lease token is stolen', () => {
    const db = dbState.db!;
    const token = tryAcquireWorImportLease(db, null)!;
    const watch = { lost: false };

    requireWorImportLease(db, token, watch);
    applyWorCatalogMutation(db, db, {
      heroes: [{ slug: 'lian', name: 'Lian', class: 'marksman', faction: 'watchguard', rarity: 'legendary' }],
      artifacts: [],
      demons: [],
    });

    db.prepare('UPDATE import_lease SET lock_token = ? WHERE id = 1').run('stolen');
    expect(() => {
      requireWorImportLease(db, token, watch);
      applyWorCatalogMutation(db, db, {
        heroes: [{ slug: 'hex', name: 'Hex', class: 'fighter', faction: 'chaos_dominion', rarity: 'legendary' }],
        artifacts: [],
        demons: [],
      });
    }).toThrow(WorImportLeaseLostError);

    const slugs = db.prepare('SELECT slug FROM catalog_heroes ORDER BY slug').all() as Array<{ slug: string }>;
    expect(slugs.map((r) => r.slug)).toEqual(['lian']);
  });
});
