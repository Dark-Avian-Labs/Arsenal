import { log, sha256File, snapshotSyncState } from '@dark-avian-labs/server-kit';

import { armoryAdminLog } from './adminLog.ts';
import { stopModListCacheCleanup } from './cache/modListCache.ts';
import { CODEX_WARFRAME_CATALOG_DB_PATH, ensureDataDirs } from './config.ts';
import { closeAll, getCatalogDb } from './db/connection.ts';
import { repairPlaceholderArtifactSlots } from './db/repairArtifactSlots.ts';
import { createAppSchema } from './db/schema.ts';
import {
  catalogWarframeCount,
  codexCatalogDbExists,
  syncCodexWarframeCatalog,
} from './import/codexCatalog.ts';

const catalogSyncState = snapshotSyncState('armory_catalog_sync_state');

let stopAdminLogPrune: (() => void) | null = null;

export function initArmory(): void {
  ensureDataDirs();
  createAppSchema();
  armoryAdminLog.ensureSchema();
  stopAdminLogPrune ??= armoryAdminLog.startDailyPrune();
  repairPlaceholderArtifactSlots();

  try {
    if (codexCatalogDbExists()) {
      const sourceSha256 = sha256File(CODEX_WARFRAME_CATALOG_DB_PATH);
      const lastSyncedSha256 = catalogSyncState.lastSourceSha256(getCatalogDb());
      if (catalogWarframeCount() === 0 || sourceSha256 !== lastSyncedSha256) {
        const summary = armoryAdminLog.run(
          { kind: 'catalog.boot_sync', staleAfterMs: 0 },
          (runLog) =>
            syncCodexWarframeCatalog({
              onLog: (message, level = 'info') => {
                if (level === 'error') runLog.warn(message);
                else runLog.progress(message);
              },
            }),
          (result) => ({
            tables: result.tables,
            imagesCopied: result.imagesCopied,
            imagesSkipped: result.imagesSkipped,
          }),
        );
        catalogSyncState.recordSourceSha256(getCatalogDb(), sourceSha256);
        log('info', 'Boot-synced Codex Warframe catalog into Armory', {
          source: CODEX_WARFRAME_CATALOG_DB_PATH,
          tables: summary.tables,
          imagesCopied: summary.imagesCopied,
        });
      }
    }
  } catch (error) {
    log('warn', 'Codex catalog sync skipped on boot', {
      error: error instanceof Error ? error.message : String(error),
      source: CODEX_WARFRAME_CATALOG_DB_PATH,
    });
  }
}

export function closeArmory(): void {
  stopAdminLogPrune?.();
  stopAdminLogPrune = null;
  stopModListCacheCleanup();
  closeAll();
}
