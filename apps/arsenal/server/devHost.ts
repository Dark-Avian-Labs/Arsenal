import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

/** Seeded local databases. Never a production path. Empty means the app's own data dir. */
export function resolveAgentDataDir(env: NodeJS.ProcessEnv, home = os.homedir()): string {
  const configured = env.ARSENAL_DATA_DIR?.trim() ?? '';
  if (configured) return configured;
  const seeded = path.join(home, '.local', 'share', 'arsenal-dev', 'data');
  return fs.existsSync(seeded) ? seeded : '';
}

export function assertDevHostAllowed(nodeEnv: string | undefined): void {
  if ((nodeEnv ?? '').trim() === 'production') {
    throw new Error('Refusing to run the dev host with NODE_ENV=production.');
  }
}
