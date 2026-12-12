import { createHash } from 'node:crypto';
import fs from 'node:fs';

import type { SqliteDatabase } from './sqlite.ts';

const TABLE_NAME = /^[a-z][a-z0-9_]*$/;

export interface SnapshotSyncState {
  /** SHA-256 of the catalog snapshot file last copied in, or null when none was recorded. */
  lastSourceSha256(db: SqliteDatabase): string | null;
  /** Records the SHA-256 of the snapshot file that was just copied in. */
  recordSourceSha256(db: SqliteDatabase, sourceSha256: string): void;
}

export function sha256File(filePath: string): string {
  return createHash('sha256').update(fs.readFileSync(filePath)).digest('hex');
}

/**
 * Single-row table that remembers which catalog snapshot an app last copied in, so boot only
 * re-imports when the snapshot file changed.
 */
export function snapshotSyncState(tableName: string): SnapshotSyncState {
  if (!TABLE_NAME.test(tableName)) {
    throw new Error(`Invalid snapshot sync state table name: ${tableName}`);
  }
  const ensureTable = (db: SqliteDatabase): void => {
    db.exec(`
      CREATE TABLE IF NOT EXISTS ${tableName} (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        source_sha256 TEXT NOT NULL,
        synced_at TEXT NOT NULL
      )
    `);
  };
  return {
    lastSourceSha256(db) {
      ensureTable(db);
      const row = db.prepare(`SELECT source_sha256 FROM ${tableName} WHERE id = 1`).get() as
        | { source_sha256?: string }
        | undefined;
      return row?.source_sha256 ?? null;
    },
    recordSourceSha256(db, sourceSha256) {
      ensureTable(db);
      db.prepare(
        `INSERT INTO ${tableName} (id, source_sha256, synced_at)
         VALUES (1, ?, datetime('now'))
         ON CONFLICT(id) DO UPDATE SET
           source_sha256 = excluded.source_sha256,
           synced_at = excluded.synced_at`,
      ).run(sourceSha256);
    },
  };
}
