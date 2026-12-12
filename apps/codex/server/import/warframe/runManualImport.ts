import { log } from '@dark-avian-labs/server-kit';

import { ensureDataDirs } from '../../config.ts';
import { runStartupPipeline } from './startupPipeline.ts';

async function main(): Promise<void> {
  log('info', 'Manual import: full data pipeline (official exports → SQLite → enrichments)');
  ensureDataDirs();
  await runStartupPipeline({
    cliReport: true,
  });
}

main().catch((error: unknown) => {
  log('error', 'Manual import pipeline failed', {
    error: error instanceof Error ? error.message : String(error),
    stack: error instanceof Error ? error.stack : undefined,
  });
  process.exitCode = 1;
});
