import { createAppAdminLog } from '@dark-avian-labs/server-kit';

import { getWarframeDb } from './games/warframe/index.ts';

/** Codex admin events and runs, stored in the Codex Warframe database. */
export const codexAdminLog = createAppAdminLog({ appId: 'codex', getDb: () => getWarframeDb() });
