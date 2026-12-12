const ENCRYPTED_PREFIX = 'encrypted:';

function trimEnv(value: string | undefined): string {
  return value?.trim() ?? '';
}

export function isEncryptedEnvValue(value: string | undefined): boolean {
  return trimEnv(value).startsWith(ENCRYPTED_PREFIX);
}

/**
 * Validates the Clerk env. The publishable key lives only in VITE_CLERK_PUBLISHABLE_KEY (shared by
 * the client bundle and the server); it is deliberately not copied into CLERK_PUBLISHABLE_KEY.
 * The server middleware passes it to Clerk explicitly.
 */
export function normalizeClerkEnv(options?: { requireKeys?: boolean }): void {
  const requireKeys = options?.requireKeys ?? process.env.NODE_ENV === 'production';
  const publishable = trimEnv(process.env.VITE_CLERK_PUBLISHABLE_KEY);
  const secret = trimEnv(process.env.CLERK_SECRET_KEY);

  if (requireKeys) {
    for (const [name, value] of [
      ['VITE_CLERK_PUBLISHABLE_KEY', publishable],
      ['CLERK_SECRET_KEY', secret],
    ] as const) {
      if (isEncryptedEnvValue(value)) {
        throw new Error(
          `[FATAL] ${name} is still encrypted. Ensure DOTENV_PRIVATE_KEY_* is available (see .env.keys) or run via dotenvx.`,
        );
      }
    }

    if (!publishable || !secret) {
      throw new Error('[FATAL] VITE_CLERK_PUBLISHABLE_KEY and CLERK_SECRET_KEY must be set.');
    }
  }
}
