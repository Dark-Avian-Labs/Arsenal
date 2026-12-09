import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { afterEach, describe, expect, it, vi } from 'vitest';

import { defineAppVite, parseEnvText, readConfigEnv } from './vite.ts';

describe('defineAppVite', () => {
  const originalCwd = process.cwd();
  let tmpDir: string | null = null;

  afterEach(() => {
    process.chdir(originalCwd);
    vi.unstubAllEnvs();
    if (tmpDir) {
      fs.rmSync(tmpDir, { recursive: true, force: true });
      tmpDir = null;
    }
  });

  it('strips encrypted: dotenvx values from Vite defines and respects env precedence', () => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dal-vite-config-'));
    fs.writeFileSync(
      path.join(tmpDir, '.env.production'),
      ['VITE_SECRET_LEAK=encrypted:abc123', 'VITE_FROM_FILE=file-val', 'VITE_OVERRIDDEN=from-file'].join('\n'),
    );
    process.chdir(tmpDir);

    vi.stubEnv('APP_VERSION', '2.3.4');
    vi.stubEnv('VITE_OVERRIDDEN', 'from-process');
    vi.stubEnv('VITE_ENC_PROCESS', 'encrypted:xyz');

    const factory = defineAppVite({
      rootDir: tmpDir,
      defines: {
        VITE_FROM_FILE: 'fallback-1',
        VITE_OVERRIDDEN: 'fallback-2',
        VITE_ENC_PROCESS: 'fallback-3',
      },
    });
    const config =
      typeof factory === 'function'
        ? factory({ mode: 'production', command: 'build', isSsrBuild: false, isPreview: false })
        : factory;

    expect(config.define).toMatchObject({
      'import.meta.env.VITE_APP_VERSION': '"2.3.4"',
      'import.meta.env.VITE_SECRET_LEAK': '""',
      'import.meta.env.VITE_FROM_FILE': '"file-val"',
      'import.meta.env.VITE_OVERRIDDEN': '"from-process"',
      'import.meta.env.VITE_ENC_PROCESS': '"fallback-3"',
    });
  });

  it('parses plaintext dotenv text', () => {
    expect(
      parseEnvText(
        ['# c', 'A=1', 'export B="two words"', "C='x # y'", 'D=plain # trailing', 'bad line', ''].join('\n'),
      ),
    ).toEqual({ A: '1', B: 'two words', C: 'x # y', D: 'plain' });
  });

  it('reads .env.config* layers: per-environment beats shared, own directory beats the host directory', () => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dal-vite-layers-'));
    const own = path.join(tmpDir, 'own');
    const host = path.join(tmpDir, 'host');
    fs.mkdirSync(own);
    fs.mkdirSync(host);
    fs.writeFileSync(path.join(own, '.env.config'), 'VITE_APP_NAME=Own\nVITE_BOTH=own-shared\n');
    fs.writeFileSync(path.join(host, '.env.config'), 'VITE_BOTH=host-shared\nVITE_LEGAL=host-legal\n');
    fs.writeFileSync(
      path.join(host, '.env.config.production'),
      'VITE_CLERK_PUBLISHABLE_KEY=pk_live_x\nVITE_LEGAL=host-prod-legal\n',
    );
    fs.writeFileSync(path.join(host, '.env.config.development'), 'VITE_CLERK_PUBLISHABLE_KEY=pk_test_x\n');

    expect(readConfigEnv([own, host], 'production')).toEqual({
      VITE_APP_NAME: 'Own',
      VITE_BOTH: 'own-shared',
      VITE_CLERK_PUBLISHABLE_KEY: 'pk_live_x',
      VITE_LEGAL: 'host-prod-legal',
    });
    expect(readConfigEnv([own, host], 'development').VITE_CLERK_PUBLISHABLE_KEY).toBe('pk_test_x');
  });

  it('exposes VITE_* from the own and host .env.config files to the client; process.env still wins', () => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dal-vite-config-files-'));
    const app = path.join(tmpDir, 'app');
    const host = path.join(tmpDir, 'host');
    fs.mkdirSync(app);
    fs.mkdirSync(host);
    fs.writeFileSync(path.join(app, '.env.config'), 'VITE_SEARCH_PLACEHOLDER=Search apps\nPORT=3001\n');
    fs.writeFileSync(
      path.join(host, '.env.config.production'),
      'VITE_CLERK_PUBLISHABLE_KEY=pk_live_host\nVITE_SHARED_THEME_COOKIE_DOMAIN=.example.test\n',
    );
    process.chdir(app);
    vi.stubEnv('VITE_SHARED_THEME_COOKIE_DOMAIN', '.override.test');

    const factory = defineAppVite({ rootDir: app, hostEnvDir: '../host' });
    const config =
      typeof factory === 'function'
        ? factory({ mode: 'production', command: 'build', isSsrBuild: false, isPreview: false })
        : factory;

    expect(config.define).toMatchObject({
      'import.meta.env.VITE_SEARCH_PLACEHOLDER': '"Search apps"',
      'import.meta.env.VITE_CLERK_PUBLISHABLE_KEY': '"pk_live_host"',
      'import.meta.env.VITE_SHARED_THEME_COOKIE_DOMAIN': '".override.test"',
    });
    expect(Object.keys(config.define ?? {})).not.toContain('import.meta.env.PORT');
  });
});
