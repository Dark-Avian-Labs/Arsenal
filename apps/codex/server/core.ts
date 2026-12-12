import { isEncryptedEnvValue } from '@dark-avian-labs/server-kit';

const DEFAULT_CODEX_APP_ID = 'codex';

export function getCodexAppId(): string {
  const raw = process.env.APP_ID?.trim().toLowerCase();
  if (!raw || isEncryptedEnvValue(raw)) {
    return DEFAULT_CODEX_APP_ID;
  }
  return raw;
}
