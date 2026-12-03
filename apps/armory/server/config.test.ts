import path from 'node:path';

import { afterEach, describe, expect, it, vi } from 'vitest';

const keys = ['ARMORY_DB_PATH', 'USER_DB_PATH', 'WARFRAME_CATALOG_DB_PATH', 'ARSENAL_SKIP_LOAD_ENV'] as const;

describe('armory sqlite paths', () => {
  const saved = new Map<string, string | undefined>();

  afterEach(() => {
    vi.resetModules();
    for (const key of keys) {
      const value = saved.get(key);
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    saved.clear();
  });

  it('refuses one file for the catalog and the user builds', async () => {
    for (const key of keys) saved.set(key, process.env[key]);
    process.env.ARSENAL_SKIP_LOAD_ENV = '1';
    const same = path.join(path.sep, 'tmp', 'armory-same.db');
    process.env.ARMORY_DB_PATH = same;
    process.env.USER_DB_PATH = same;
    delete process.env.WARFRAME_CATALOG_DB_PATH;
    await expect(import('./config.ts')).rejects.toThrow(/different files/);
  });
});
