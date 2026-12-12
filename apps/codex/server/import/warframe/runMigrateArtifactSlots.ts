import path from 'path';

import { log, SqliteDatabase } from '@dark-avian-labs/server-kit';
import { migrateArtifactSlotsFromOverframe } from '@dark-avian-labs/warframe-catalog/server';

function resolveDbPath(): string {
  const arg = process.argv.find((a) => !a.startsWith('-') && a.endsWith('.db'));
  if (arg) return path.resolve(arg);
  const env = process.env.WARFRAME_CATALOG_DB_PATH?.trim();
  if (env) return path.resolve(env);
  return path.resolve('data', 'warframe-catalog.db');
}

function main(): void {
  const dryRun = process.argv.includes('--dry-run');
  const dbPath = resolveDbPath();
  const db = new SqliteDatabase(dbPath);
  const summary = migrateArtifactSlotsFromOverframe(db, { dryRun });
  db.close();

  log('info', 'Artifact slot migration', { ...summary, dbPath });
}

main();
