import { ApiError } from '../api/apiFetch';
import { i18n } from './instance';

export type TranslateFn = (key: string | string[], options?: { defaultValue?: string }) => string;

export interface TranslateApiErrorOptions {
  /** Key used when nothing more specific matches. Defaults to "ui:errors.generic". */
  fallbackKey?: string;
  /** Show the server's (English) message when no translation exists for its code. Defaults to true. */
  useMessage?: boolean;
}

const defaultTranslate: TranslateFn = (key, options) => i18n.t(key, options ?? {});

/**
 * Turns an API error into display text: a translation for ApiError.code (app "errors.<code>",
 * then shared "ui:errors.<code>"), else the error message (English fallback), else a generic error.
 */
export function translateApiError(
  err: unknown,
  t: TranslateFn = defaultTranslate,
  options: TranslateApiErrorOptions = {},
): string {
  const fallbackKey = options.fallbackKey ?? 'ui:errors.generic';
  const useMessage = options.useMessage ?? true;
  if (err instanceof TypeError) return t(['errors.offline', 'ui:errors.offline']);
  if (err instanceof Error && err.name === 'TimeoutError') {
    return t(['errors.timeout', 'ui:errors.timeout']);
  }
  const message = useMessage && err instanceof Error && err.message ? err.message : null;
  const fallback = () => message ?? t(fallbackKey);
  if (err instanceof ApiError && err.code) {
    return t(['errors.' + err.code, 'ui:errors.' + err.code], { defaultValue: fallback() });
  }
  return fallback();
}
