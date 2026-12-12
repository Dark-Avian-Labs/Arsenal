import fs from 'node:fs';

import { log, sha256File, snapshotSyncState } from '@dark-avian-labs/server-kit';

import { CODEX_WOR_DB_PATH, ensureDataDirs } from './config.ts';
import { closeAppDb, getAppDb } from './db/appDb.ts';
import { catalogArtifactCount, catalogHeroCount } from './db/queries.ts';
import { importCodexCatalog } from './import/codexCatalog.ts';

const catalogSyncState = snapshotSyncState('outfitter_catalog_sync_state');

export function initOutfitter(): void {
  ensureDataDirs();
  try {
    const db = getAppDb();
    const hasCodexDb = fs.existsSync(CODEX_WOR_DB_PATH) && fs.statSync(CODEX_WOR_DB_PATH).size > 0;
    if (!hasCodexDb) return;

    const sourceSha256 = sha256File(CODEX_WOR_DB_PATH);
    const lastSyncedSha256 = catalogSyncState.lastSourceSha256(db);
    if (
      catalogHeroCount(db) === 0 ||
      catalogArtifactCount(db) === 0 ||
      sourceSha256 !== lastSyncedSha256
    ) {
      const summary = importCodexCatalog();
      catalogSyncState.recordSourceSha256(db, sourceSha256);
      log('info', 'Imported Codex WoR catalog', summary);
    }
  } catch (error) {
    log('warn', 'Codex catalog import skipped', {
      error: error instanceof Error ? error.message : String(error),
    });
  }
}

export function closeOutfitter(): void {
  closeAppDb();
}
