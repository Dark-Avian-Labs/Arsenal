import { afterEach, describe, expect, it, vi } from 'vitest';

import { getCodexAppId } from './core.ts';

// Auth state and admin guards are shared; see packages/server-kit/src/auth/middleware.test.ts.
describe('getCodexAppId', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('defaults to codex, normalizes case, and ignores encrypted values', () => {
    vi.stubEnv('APP_ID', '');
    expect(getCodexAppId()).toBe('codex');

    vi.stubEnv('APP_ID', 'Codex');
    expect(getCodexAppId()).toBe('codex');

    vi.stubEnv('APP_ID', 'encrypted:bkmgizxogipnovixrybd5kaf7cktxstv75e3nn7xbdj');
    expect(getCodexAppId()).toBe('codex');
  });
});
