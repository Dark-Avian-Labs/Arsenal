/**
 * Machine-readable error codes. Every error response keeps its English `error` message and adds a
 * `code` the client translates (client/i18n/locales: errors.<code>), so the message stays the
 * fallback for scripts and older callers.
 */
const MESSAGES = {
  invalid_range: 'invalid range',
  app_not_found: 'app not found',
  ingest_not_configured: 'Ingest token not configured',
  unauthorized: 'Unauthorized',
} as const;

export type ApiErrorCode = keyof typeof MESSAGES;

export const API_ERROR_CODES = Object.keys(MESSAGES) as ApiErrorCode[];

export function errorBody(code: ApiErrorCode): { error: string; code: ApiErrorCode } {
  return { error: MESSAGES[code], code };
}
