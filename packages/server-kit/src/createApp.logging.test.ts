import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { afterEach, describe, expect, it, vi } from 'vitest';

import { createApp } from './createApp.ts';
import { withServer } from './testing/index.ts';

describe('createApp api_request logging', () => {
  let root = '';

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
    if (root) fs.rmSync(root, { recursive: true, force: true });
    root = '';
  });

  it('skips routine 401 and 404 responses but keeps other 4xx and 5xx', async () => {
    vi.stubEnv('VITE_CLERK_PUBLISHABLE_KEY', '');
    vi.stubEnv('CLERK_SECRET_KEY', '');
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'server-kit-log-'));
    const { app, apiRouter } = createApp({
      appName: 'TestApp',
      appId: 'test',
      appVersion: '1.0.0',
      projectRoot: root,
      nodeEnv: 'test',
      trustProxy: false,
      secureCookies: false,
      legalPageUrl: 'https://example.com/legal',
    });
    apiRouter.get('/status/:code', (req, res) => {
      res.status(Number(req.params.code)).json({});
    });
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});

    await withServer(app, async (baseUrl) => {
      for (const code of [401, 404, 403, 500]) {
        await fetch(`${baseUrl}/api/status/${code}`);
      }
      await fetch(`${baseUrl}/api/does-not-exist`);
    });

    const requestLines = (spy: typeof warn) =>
      spy.mock.calls
        .map(([line]) => JSON.parse(String(line)) as { msg: string; status: number })
        .filter((line) => line.msg === 'api_request')
        .map((line) => line.status);
    expect(requestLines(warn)).toEqual([403]);
    expect(requestLines(error)).toEqual([500]);
  });
});
