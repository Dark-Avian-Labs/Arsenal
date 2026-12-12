import { translateApiError } from '@dark-avian-labs/ui';
import i18n from 'i18next';

export function apiErrorMessage(err: unknown, fallbackKey: string): string {
  return translateApiError(err, (key, options) => i18n.t(key, options ?? {}), {
    fallbackKey,
    useMessage: false,
  });
}
