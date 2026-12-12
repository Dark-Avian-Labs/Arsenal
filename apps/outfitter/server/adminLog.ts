import { createAppAdminLog } from '@dark-avian-labs/server-kit';

import { getAppDb } from './db/appDb.ts';

/** Outfitter admin events and runs, stored in the Outfitter app database. */
export const outfitterAdminLog = createAppAdminLog({ appId: 'outfitter', getDb: () => getAppDb() });
