import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { defineAppVite } from '@dark-avian-labs/config/vite';

const rootDir = path.dirname(fileURLToPath(import.meta.url));

export default defineAppVite({
  rootDir,
  hostEnvDir: '../arsenal',
  proxyPaths: ['/api', '/wor-images'],
  defines: { VITE_APP_NAME: 'Codex', VITE_APP_ID: 'codex' },
});
