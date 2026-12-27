import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parseEnv } from 'node:util';

/** Seeded local databases. Never a production path. Empty means the app's own data dir. */
export function resolveAgentDataDir(env: NodeJS.ProcessEnv, home = os.homedir()): string {
  const configured = env.ARSENAL_DATA_DIR?.trim() ?? '';
  if (configured) return configured;
  const seeded = path.join(home, '.local', 'share', 'arsenal-dev', 'data');
  return fs.existsSync(seeded) ? seeded : '';
}

export function assertDevHostAllowed(nodeEnv: string | undefined): void {
  if ((nodeEnv ?? '').trim() === 'production') {
    throw new Error('Refusing to run the dev host with NODE_ENV=production.');
  }
}

const PREVIEW_SUBDOMAINS = ['codex', 'armory', 'outfitter', 'budget'] as const;

export function readDevHostConfig(file: string): Record<string, string | undefined> {
  return fs.existsSync(file) ? parseEnv(fs.readFileSync(file, 'utf8')) : {};
}

/**
 * Env overrides that let the dev host sit behind an HTTPS reverse proxy on
 * `<app>.<ARSENAL_PREVIEW_DOMAIN>`. Values set in the shell win over the config file.
 */
export function resolvePreviewEnv(
  env: NodeJS.ProcessEnv,
  config: Record<string, string | undefined>,
): { origins: string[]; env: Record<string, string> } {
  const domain = (env.ARSENAL_PREVIEW_DOMAIN ?? config.ARSENAL_PREVIEW_DOMAIN ?? '')
    .trim()
    .toLowerCase()
    .replace(/^\.+|\.+$/g, '');
  if (!domain) return { origins: [], env: {} };

  const origins = PREVIEW_SUBDOMAINS.map((subdomain) => `https://${subdomain}.${domain}`);
  const existing = (env.ALLOWED_APP_ORIGINS ?? config.ALLOWED_APP_ORIGINS ?? '')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);

  return {
    origins,
    env: {
      ALLOWED_APP_ORIGINS: [...new Set([...existing, ...origins])].join(','),
      TRUST_PROXY: env.TRUST_PROXY?.trim() || 'true',
      BASE_DOMAIN: env.BASE_DOMAIN?.trim() || domain,
      BASE_PROTOCOL: env.BASE_PROTOCOL?.trim() || 'https',
      VITE_SHARED_THEME_COOKIE_DOMAIN:
        env.VITE_SHARED_THEME_COOKIE_DOMAIN?.trim() ||
        config.VITE_SHARED_THEME_COOKIE_DOMAIN?.trim() ||
        `.${domain}`,
    },
  };
}
