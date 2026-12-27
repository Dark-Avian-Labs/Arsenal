import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

import { assertDevHostAllowed, readDevHostConfig, resolveAgentDataDir, resolvePreviewEnv } from './devHost.ts';

describe('dev host', () => {
  it('uses ARSENAL_DATA_DIR when set, otherwise the seeded home dir, otherwise nothing', () => {
    const home = fs.mkdtempSync(path.join(os.tmpdir(), 'arsenal-dev-home-'));
    const seeded = path.join(home, '.local', 'share', 'arsenal-dev', 'data');
    expect(resolveAgentDataDir({ ARSENAL_DATA_DIR: '/tmp/explicit' }, home)).toBe('/tmp/explicit');
    expect(resolveAgentDataDir({}, home)).toBe('');
    fs.mkdirSync(seeded, { recursive: true });
    expect(resolveAgentDataDir({}, home)).toBe(seeded);
    expect(resolveAgentDataDir({ ARSENAL_DATA_DIR: '  ' }, home)).toBe(seeded);
  });

  it('refuses to start when NODE_ENV is production', () => {
    expect(() => assertDevHostAllowed('production')).toThrow(/production/);
    expect(() => assertDevHostAllowed(' production ')).toThrow(/production/);
    expect(() => assertDevHostAllowed('development')).not.toThrow();
    expect(() => assertDevHostAllowed(undefined)).not.toThrow();
  });

  it('adds the HTTPS preview origins and proxy settings for ARSENAL_PREVIEW_DOMAIN', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'arsenal-dev-config-'));
    const file = path.join(dir, '.env.config.development');
    fs.writeFileSync(
      file,
      '# comment\nALLOWED_APP_ORIGINS=http://codex.localhost:3106\nVITE_SHARED_THEME_COOKIE_DOMAIN=\nARSENAL_PREVIEW_DOMAIN=Preview.Example\n',
    );
    const preview = resolvePreviewEnv({}, readDevHostConfig(file));
    expect(preview.origins).toEqual([
      'https://codex.preview.example',
      'https://armory.preview.example',
      'https://outfitter.preview.example',
      'https://budget.preview.example',
    ]);
    expect(preview.env).toEqual({
      ALLOWED_APP_ORIGINS: ['http://codex.localhost:3106', ...preview.origins].join(','),
      TRUST_PROXY: 'true',
      BASE_DOMAIN: 'preview.example',
      BASE_PROTOCOL: 'https',
      VITE_SHARED_THEME_COOKIE_DOMAIN: '.preview.example',
    });
  });

  it('lets shell values override the preview config and disables it when empty', () => {
    const config = { ARSENAL_PREVIEW_DOMAIN: 'preview.example', ALLOWED_APP_ORIGINS: 'http://a' };
    expect(resolvePreviewEnv({ ARSENAL_PREVIEW_DOMAIN: '' }, config)).toEqual({
      origins: [],
      env: {},
    });
    expect(resolvePreviewEnv({}, readDevHostConfig('/nonexistent/.env.config'))).toEqual({
      origins: [],
      env: {},
    });
    const preview = resolvePreviewEnv(
      { ALLOWED_APP_ORIGINS: 'http://b', TRUST_PROXY: 'false', BASE_DOMAIN: 'other.example' },
      config,
    );
    expect(preview.env.ALLOWED_APP_ORIGINS?.split(',')[0]).toBe('http://b');
    expect(preview.env.ALLOWED_APP_ORIGINS).not.toContain('http://a');
    expect(preview.env.TRUST_PROXY).toBe('false');
    expect(preview.env.BASE_DOMAIN).toBe('other.example');
  });
});
