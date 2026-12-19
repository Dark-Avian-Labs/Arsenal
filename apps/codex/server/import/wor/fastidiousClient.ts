import fs from 'node:fs';
import path from 'node:path';

import { fetchTextBounded, FETCH_TIMEOUT_MS } from '../warframe/http/fetchWithTimeout.ts';
import { decodeInertiaPayload } from './htmlEntities.ts';
import { FASTIDIOUS_BASE_URL } from './paths.ts';

export type FastidiousInertiaPage<TProps> = {
  component: string;
  props: TProps;
};

const INERTIA_SCRIPT_RE =
  /<script\b(?=[^>]*\bdata-page\s*=)(?=[^>]*\btype\s*=\s*(["'])application\/json\1)[^>]*>([\s\S]*?)<\/script>/i;

function readInertiaPayload(html: string): string | null {
  const scriptMatch = html.match(INERTIA_SCRIPT_RE);
  const scriptBody = scriptMatch?.[2]?.trim();
  if (scriptBody) return scriptBody;

  const attrMatch = html.match(/data-page="([^"]+)"/);
  if (!attrMatch?.[1]) return null;
  const decoded = decodeInertiaPayload(attrMatch[1]).trim();
  return decoded.startsWith('{') ? decoded : null;
}

export function parseInertiaHtml<TProps>(html: string): FastidiousInertiaPage<TProps> {
  const payload = readInertiaPayload(html);
  if (!payload) {
    throw new Error('Fastidious page missing Inertia data-page payload');
  }
  return JSON.parse(payload) as FastidiousInertiaPage<TProps>;
}

function fastidiousUserAgent(): string {
  return process.env.WOR_FASTIDIOUS_USER_AGENT?.trim() || 'CodexWoRImport/1.0';
}

export async function fetchFastidiousInertiaPage<TProps>(routePath: string): Promise<{
  page: FastidiousInertiaPage<TProps>;
  rawHtml: string;
}> {
  const url = `${FASTIDIOUS_BASE_URL}${routePath.startsWith('/') ? routePath : `/${routePath}`}`;
  const { response, text: rawHtml } = await fetchTextBounded(
    url,
    { headers: { 'User-Agent': fastidiousUserAgent(), Accept: 'text/html' } },
    FETCH_TIMEOUT_MS.htmlPage,
  );
  if (!response.ok) {
    throw new Error(`Fastidious fetch failed (${response.status}) for ${url}`);
  }
  return { page: parseInertiaHtml<TProps>(rawHtml), rawHtml };
}

export function sanitizeCacheSlug(slug: string): string | null {
  const trimmed = slug.trim();
  if (!trimmed || !/^[a-z0-9][a-z0-9_-]*$/i.test(trimmed)) {
    return null;
  }
  return trimmed;
}

export function readCachedJson<T>(filePath: string): T {
  return JSON.parse(fs.readFileSync(filePath, 'utf8')) as T;
}

export function writeCachedJson(filePath: string, value: unknown): void {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
}

export async function loadOrFetchJsonCache<T>(
  cachePath: string,
  live: boolean,
  fetcher: () => Promise<T>,
): Promise<T> {
  if (!live && fs.existsSync(cachePath)) {
    return readCachedJson<T>(cachePath);
  }
  const value = await fetcher();
  writeCachedJson(cachePath, value);
  return value;
}

export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
