import { createAppAdminLog } from '@dark-avian-labs/server-kit';

import { getAppDb } from './db/connection.ts';

/** BudgetPlanner admin events, stored in the BudgetPlanner app database. */
export const budgetAdminLog = createAppAdminLog({
  appId: 'budgetplanner',
  getDb: () => getAppDb(),
});
