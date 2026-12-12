import { afterEach, describe, expect, it, vi } from 'vitest';

import { isEncryptedEnvValue, normalizeClerkEnv } from './clerkEnv.ts';

describe('clerkEnv', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('accepts VITE_CLERK_PUBLISHABLE_KEY alone and does not copy it to CLERK_PUBLISHABLE_KEY', () => {
    vi.stubEnv('CLERK_PUBLISHABLE_KEY', '');
    vi.stubEnv('VITE_CLERK_PUBLISHABLE_KEY', 'pk_live_example');
    vi.stubEnv('CLERK_SECRET_KEY', 'sk_live_example');
    vi.stubEnv('NODE_ENV', 'production');

    expect(() => normalizeClerkEnv()).not.toThrow();

    expect(process.env.CLERK_PUBLISHABLE_KEY).toBe('');
  });

  it('ignores a legacy CLERK_PUBLISHABLE_KEY when the VITE_ key is missing', () => {
    vi.stubEnv('CLERK_PUBLISHABLE_KEY', 'pk_live_example');
    vi.stubEnv('VITE_CLERK_PUBLISHABLE_KEY', '');
    vi.stubEnv('CLERK_SECRET_KEY', 'sk_live_example');
    vi.stubEnv('NODE_ENV', 'production');

    expect(() => normalizeClerkEnv()).toThrow(/VITE_CLERK_PUBLISHABLE_KEY/);
  });

  it('throws when Clerk values are still encrypted', () => {
    vi.stubEnv('VITE_CLERK_PUBLISHABLE_KEY', 'encrypted:abc');
    vi.stubEnv('CLERK_SECRET_KEY', 'sk_live_example');
    vi.stubEnv('NODE_ENV', 'production');

    expect(() => normalizeClerkEnv()).toThrow(/still encrypted/i);
  });

  it('throws in production when required keys are missing, unless requireKeys is false', () => {
    vi.stubEnv('VITE_CLERK_PUBLISHABLE_KEY', '');
    vi.stubEnv('CLERK_SECRET_KEY', '');
    vi.stubEnv('NODE_ENV', 'production');

    expect(() => normalizeClerkEnv()).toThrow(/Clerk/i);
    expect(() => normalizeClerkEnv({ requireKeys: false })).not.toThrow();
  });

  it('detects encrypted dotenvx values', () => {
    expect(isEncryptedEnvValue('encrypted:abc')).toBe(true);
    expect(isEncryptedEnvValue('pk_live_example')).toBe(false);
    expect(isEncryptedEnvValue(undefined)).toBe(false);
  });
});
