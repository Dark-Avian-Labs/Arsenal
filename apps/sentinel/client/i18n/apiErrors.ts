import { ApiError, i18n, translateApiError } from '@dark-avian-labs/ui';

// Sentinel's own routes send a machine-readable "code"; the shared auth middleware does not,
// so its 401/403 answers are mapped by status.
const STATUS_CODES: Record<number, string> = {
  401: 'unauthorized',
  403: 'admin_required',
  404: 'not_found',
};

/** Turns a failed fetch response into an ApiError carrying the server's error code. */
export async function responseError(res: Response): Promise<ApiError> {
  let message = 'Request failed';
  let code: string | undefined;
  try {
    const data = (await res.clone().json()) as { error?: unknown; code?: unknown };
    if (typeof data.error === 'string' && data.error) message = data.error;
    if (typeof data.code === 'string' && data.code) code = data.code;
  } catch {}
  return new ApiError(message, res.status, [], code ?? STATUS_CODES[res.status]);
}

/** Display text for an error in the current language; the server's English message is never shown. */
export function describeError(err: unknown, fallbackKey: string): string {
  return translateApiError(err, (key, options) => i18n.t(key, options ?? {}), {
    fallbackKey,
    useMessage: false,
  });
}
