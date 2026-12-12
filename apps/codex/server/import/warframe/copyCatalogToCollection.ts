import { log } from '@dark-avian-labs/server-kit';
import { SqliteDatabase } from '@dark-avian-labs/server-kit';

import { WARFRAME_CATALOG_DB_PATH } from '../../config.ts';
import { getWarframeDb } from '../../games/warframe/index.ts';
import {
  loadCatalogDisplayNamesDe,
  loadWorksheetSource,
  syncCatalogMasterFromSource,
  syncCatalogNamesDe,
} from '../../services/warframeSync.ts';

export function copyCatalogToCollection(): {
  worksheets: number;
  totalNames: number;
} {
  const catalogDb = new SqliteDatabase(WARFRAME_CATALOG_DB_PATH, {
    readonly: true,
    fileMustExist: true,
  });
  catalogDb.pragma('busy_timeout = 5000');
  try {
    const { sourceByWorksheet, arcaneMaxLevelByCanonicalKey } = loadWorksheetSource(catalogDb);
    const collectionDb = getWarframeDb();
    syncCatalogMasterFromSource(
      collectionDb,
      sourceByWorksheet,
      arcaneMaxLevelByCanonicalKey,
      true,
    );
    syncCatalogNamesDe(collectionDb, loadCatalogDisplayNamesDe(catalogDb));
    let totalNames = 0;
    for (const names of Object.values(sourceByWorksheet)) {
      totalNames += names.size;
    }
    const worksheets = Object.keys(sourceByWorksheet).length;
    log('info', 'Copied Warframe catalog rows into collection DB', {
      worksheets,
      totalNames,
    });
    return { worksheets, totalNames };
  } finally {
    catalogDb.close();
  }
}
