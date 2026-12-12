import { createAppAdminLog } from '@dark-avian-labs/server-kit';

import { getMetricsDb } from './metrics/db.ts';

/** Sentinel admin events, stored in the Sentinel metrics database. */
export const sentinelAdminLog = createAppAdminLog({
  appId: 'sentinel',
  getDb: () => getMetricsDb(),
});
