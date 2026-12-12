import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { defineAppPlaywright } from '@dark-avian-labs/config/playwright';

const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'arsenal-e2e-'));

export default defineAppPlaywright({
  port: '3106',
  portEnv: 'ARSENAL_E2E_PORT',
  command: 'node scripts/e2e-server.mjs',
  timeout: 90_000,
  env: {
    ARSENAL_DATA_DIR: dataDir,
    BASE_DOMAIN: 'example.com',
    TRUST_PROXY: 'false',
    SECURE_COOKIES: 'false',
    CLERK_WEBHOOK_SIGNING_SECRET: '',
    SENTINEL_INGEST_TOKEN: '',
    SENTINEL_INGEST_URL: '',
  },
});
