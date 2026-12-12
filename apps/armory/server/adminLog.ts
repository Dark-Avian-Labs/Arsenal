import { createAppAdminLog } from '@dark-avian-labs/server-kit';

import { getCatalogDb } from './db/connection.ts';

/** Armory admin events and runs, stored in the Armory catalog database. */
export const armoryAdminLog = createAppAdminLog({ appId: 'armory', getDb: () => getCatalogDb() });
