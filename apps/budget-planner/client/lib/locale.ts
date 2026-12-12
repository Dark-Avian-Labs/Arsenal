import { apiJson, isLocale, setLocale, type Locale } from '@dark-avian-labs/ui';

/** Saves the chosen language on the account so it follows the user across devices. */
export async function saveUserLocale(locale: Locale): Promise<void> {
  try {
    await apiJson('/api/me', {
      method: 'PATCH',
      body: JSON.stringify({ locale }),
    });
  } catch {}
}

/** Applies the language saved on the account, if any. */
export async function syncLocaleFromServer(): Promise<void> {
  try {
    const me = await apiJson<{ locale?: string }>('/api/me');
    if (isLocale(me.locale)) await setLocale(me.locale);
  } catch {}
}
