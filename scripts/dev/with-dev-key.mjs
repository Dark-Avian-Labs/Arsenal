#!/usr/bin/env node
// DRAFT. Proposed as scripts/dev/with-dev-key.mjs in Arsenal.
// Runs a command with DOTENV_PRIVATE_KEY_DEVELOPMENT in ITS environment only (never on argv, never printed).
//   node scripts/dev/with-dev-key.mjs -- dotenvx run --strict -f .env.development -- vite
// Key source, first match wins:
//   1. DOTENV_PRIVATE_KEY_DEVELOPMENT already set in the environment
//      (T3 container: Podman secret type=env; or you exported it yourself)
//   2. A local keys file OUTSIDE the repo (recommended on the PC):
//        Windows: %USERPROFILE%\.config\dotenvx\arsenal.keys
//        Linux/macOS: ~/.config/dotenvx/arsenal.keys
//      Override with DOTENV_DEV_KEYS_FILE=<path>. The file holds one line:
//        DOTENV_PRIVATE_KEY_DEVELOPMENT=<64 hex>
//      Put it there once by pasting from Vaultwarden; restrict it to your user account.
// There is no Bitwarden CLI involved.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const sep = process.argv.indexOf('--');
const cmd = sep === -1 ? process.argv.slice(2) : process.argv.slice(sep + 1);
if (cmd.length === 0) {
  console.error('usage: with-dev-key.mjs -- <command> [args...]');
  process.exit(2);
}

const env = { ...process.env };
if (!env.DOTENV_PRIVATE_KEY_DEVELOPMENT) {
  const file =
    env.DOTENV_DEV_KEYS_FILE || path.join(os.homedir(), '.config', 'dotenvx', 'arsenal.keys');
  try {
    const text = fs.readFileSync(file, 'utf8');
    const m = text.match(/^DOTENV_PRIVATE_KEY_DEVELOPMENT="?([0-9a-f]{64})"?\s*$/m);
    if (m) env.DOTENV_PRIVATE_KEY_DEVELOPMENT = m[1];
    else console.error(`[dev-key] ${file} has no DOTENV_PRIVATE_KEY_DEVELOPMENT=<64 hex> line`);
  } catch {
    console.error(
      `[dev-key] no DOTENV_PRIVATE_KEY_DEVELOPMENT and no keys file at ${file}; encrypted values will stay encrypted`,
    );
  }
}

const child = spawn(cmd[0], cmd.slice(1), {
  stdio: 'inherit',
  env,
  shell: process.platform === 'win32',
});
child.on('exit', (code, signal) => process.exit(code ?? (signal ? 1 : 0)));
