import { getLocale, i18n } from '../i18n/instance';
import type { Locale } from '../i18n/locale';

export const ADMIN_LOG_LEVELS = ['info', 'warn', 'error'] as const;
export type AdminLogLevel = (typeof ADMIN_LOG_LEVELS)[number];
export type AdminLogLevelFilter = 'all' | AdminLogLevel;

export const ADMIN_RUN_STATUSES = ['running', 'succeeded', 'failed'] as const;
export type AdminLogRunStatus = (typeof ADMIN_RUN_STATUSES)[number];
export type AdminLogRunStatusFilter = 'all' | AdminLogRunStatus;

/** Mirrors server-kit's AdminEvent JSON from GET /api/admin/logs. */
export interface AdminLogEvent {
  id: number;
  ts: string;
  appId: string;
  category: string;
  action: string;
  level: AdminLogLevel;
  actorHash: string | null;
  actorMasked: string | null;
  target: string | null;
  summary: string;
  details: unknown;
  runId: number | null;
  dedupeKey: string | null;
  count: number;
}

/** Mirrors server-kit's AdminRun JSON from GET /api/admin/logs/runs. */
export interface AdminLogRun {
  id: number;
  appId: string;
  kind: string;
  status: AdminLogRunStatus;
  actorHash: string | null;
  actorMasked: string | null;
  startedAt: string;
  finishedAt: string | null;
  heartbeatAt: string | null;
  summary: unknown;
  error: string | null;
}

export interface AdminLogPage<T> {
  items: T[];
  nextCursor: string | null;
}

export const ADMIN_LOG_PAGE_SIZE = 50;
const MAX_LIVE_ITEMS = 500;

export function buildAdminLogUrl(
  base: string,
  params: Record<string, string | number | null | undefined>,
): string {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === null || value === undefined || value === '') continue;
    query.set(key, String(value));
  }
  const text = query.toString();
  if (!text) return base;
  return base + (base.includes('?') ? '&' : '?') + text;
}

export function levelLabel(level: AdminLogLevelFilter, locale: Locale = getLocale()): string {
  return i18n.t('ui:adminLog.levels.' + level, { lng: locale });
}

export function runStatusLabel(
  status: AdminLogRunStatusFilter,
  locale: Locale = getLocale(),
): string {
  return i18n.t('ui:adminLog.statuses.' + status, { lng: locale });
}

/** Turns a dotted/underscored run kind like "catalog.boot_sync" into "Catalog boot sync". */
export function humanizeRunKind(kind: string, locale: Locale = getLocale()): string {
  const fallback = humanizeRunKindWords(kind);
  const key = kind.replace(/[^A-Za-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
  if (!key) return fallback;
  return i18n.t('ui:adminLog.runKind.' + key, { lng: locale, defaultValue: fallback });
}

function humanizeRunKindWords(kind: string): string {
  const words = kind
    .replace(/([a-z\d])([A-Z])/g, '$1 $2')
    .split(/[\s._:/-]+/)
    .filter(Boolean)
    .map((word) => word.toLowerCase());
  if (words.length === 0) return kind;
  const text = words.join(' ');
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** Keeps the first and last few characters of an actor hash. */
export function truncateActor(actor: string | null | undefined, keep = 6): string {
  if (!actor) return '';
  if (actor.length <= keep * 2 + 1) return actor;
  return actor.slice(0, keep) + '…' + actor.slice(-keep);
}

export function actorLabel(row: { actorMasked: string | null; actorHash: string | null }): string {
  return row.actorMasked || truncateActor(row.actorHash);
}

const RELATIVE_UNITS: Array<[Intl.RelativeTimeFormatUnit, number]> = [
  ['year', 365 * 24 * 3600],
  ['month', 30 * 24 * 3600],
  ['week', 7 * 24 * 3600],
  ['day', 24 * 3600],
  ['hour', 3600],
  ['minute', 60],
];

export function formatRelativeTime(
  ts: string,
  now: number = Date.now(),
  locale: Locale = getLocale(),
): string {
  const time = Date.parse(ts);
  if (Number.isNaN(time)) return '';
  const seconds = Math.round((time - now) / 1000);
  if (Math.abs(seconds) < 45) return i18n.t('ui:adminLog.justNow', { lng: locale });
  const format = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' });
  for (const [unit, size] of RELATIVE_UNITS) {
    if (Math.abs(seconds) >= size) return format.format(Math.round(seconds / size), unit);
  }
  return format.format(Math.round(seconds / 60), 'minute');
}

export function formatTimestamp(ts: string): string {
  const time = Date.parse(ts);
  if (Number.isNaN(time)) return ts;
  return new Date(time).toLocaleString(undefined, {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

export function formatDuration(
  startedAt: string,
  finishedAt: string | null,
  now = Date.now(),
): string {
  const start = Date.parse(startedAt);
  const end = finishedAt ? Date.parse(finishedAt) : now;
  if (Number.isNaN(start) || Number.isNaN(end) || end < start) return '';
  const seconds = Math.round((end - start) / 1000);
  if (seconds < 60) return seconds + 's';
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return minutes + 'm ' + (seconds % 60) + 's';
  return Math.floor(minutes / 60) + 'h ' + (minutes % 60) + 'm';
}

export function hasDetails(value: unknown): boolean {
  if (value === null || value === undefined) return false;
  if (typeof value === 'object') return Object.keys(value as object).length > 0;
  return value !== '';
}

export function formatDetails(value: unknown): string {
  if (typeof value === 'string') return value;
  try {
    return JSON.stringify(value, null, 2) ?? '';
  } catch {
    return String(value);
  }
}

function includesText(haystack: Array<string | null | undefined>, needle: string): boolean {
  return haystack.some((value) => value?.toLowerCase().includes(needle));
}

export function eventMatches(
  event: AdminLogEvent,
  level: AdminLogLevelFilter,
  search: string,
): boolean {
  if (level !== 'all' && event.level !== level) return false;
  const needle = search.trim().toLowerCase();
  if (!needle) return true;
  return includesText(
    [event.summary, event.action, event.category, event.target, event.actorMasked],
    needle,
  );
}

export function runMatches(
  run: AdminLogRun,
  status: AdminLogRunStatusFilter,
  search: string,
): boolean {
  if (status !== 'all' && run.status !== status) return false;
  const needle = search.trim().toLowerCase();
  if (!needle) return true;
  return includesText([run.kind, run.error, run.actorMasked], needle);
}

function compareNewest(a: { id: number }, b: { id: number }): number {
  return b.id - a.id;
}

/** Inserts or replaces rows by id (dedupe bumps reuse the id), newest first. */
export function upsertById<T extends { id: number }>(rows: T[], incoming: T): T[] {
  const next = rows.filter((row) => row.id !== incoming.id);
  next.push(incoming);
  next.sort(compareNewest);
  return next.slice(0, MAX_LIVE_ITEMS);
}

export function appendPage<T extends { id: number }>(rows: T[], page: T[]): T[] {
  const seen = new Set(rows.map((row) => row.id));
  return [...rows, ...page.filter((row) => !seen.has(row.id))];
}

export interface SseMessage {
  event: string;
  data: string;
}

/**
 * Parses complete SSE messages out of a buffer. Returns the messages and the unparsed remainder.
 * Comments (heartbeats) and retry hints are skipped.
 */
export function parseSseBuffer(buffer: string): {
  messages: SseMessage[];
  rest: string;
} {
  const normalized = buffer.replace(/\r\n?/g, '\n');
  const blocks = normalized.split('\n\n');
  const rest = blocks.pop() ?? '';
  const messages: SseMessage[] = [];
  for (const block of blocks) {
    let event = 'message';
    const data: string[] = [];
    for (const line of block.split('\n')) {
      if (!line || line.startsWith(':')) continue;
      const colon = line.indexOf(':');
      const field = colon === -1 ? line : line.slice(0, colon);
      const value = colon === -1 ? '' : line.slice(colon + 1).replace(/^ /, '');
      if (field === 'event') event = value;
      else if (field === 'data') data.push(value);
    }
    if (data.length > 0) messages.push({ event, data: data.join('\n') });
  }
  return { messages, rest };
}
