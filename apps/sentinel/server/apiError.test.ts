import fs from 'node:fs';

import { describe, expect, it } from 'vitest';

import { API_ERROR_CODES, errorBody } from './apiError.ts';
import { INGEST_ERROR_CODES } from './metrics/ingestSchema.ts';

function locale(name: 'en' | 'de'): { errors: Record<string, string> } {
  const file = new URL(`../client/i18n/locales/${name}.json`, import.meta.url);
  return JSON.parse(fs.readFileSync(file, 'utf8')) as { errors: Record<string, string> };
}

describe('server error codes', () => {
  it('keeps the english message next to the code', () => {
    expect(errorBody('invalid_range')).toEqual({ error: 'invalid range', code: 'invalid_range' });
  });

  it('has an english and german client translation for every code', () => {
    const codes = [...API_ERROR_CODES, ...INGEST_ERROR_CODES, 'admin_required', 'not_found'];
    for (const name of ['en', 'de'] as const) {
      const { errors } = locale(name);
      for (const code of codes) {
        expect(errors[code], `${name}: errors.${code}`).toBeTruthy();
      }
    }
  });
});
