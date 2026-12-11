import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

import { assertDevHostAllowed, resolveAgentDataDir } from './devHost.ts';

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
});
