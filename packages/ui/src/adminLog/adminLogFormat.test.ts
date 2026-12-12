import { beforeEach, describe, expect, it } from 'vitest';

import { setLocale } from '../i18n/instance';
import {
  appendPage,
  buildAdminLogUrl,
  eventMatches,
  formatDuration,
  formatRelativeTime,
  humanizeRunKind,
  levelLabel,
  parseSseBuffer,
  runStatusLabel,
  runMatches,
  truncateActor,
  upsertById,
  type AdminLogEvent,
  type AdminLogRun,
} from './adminLogFormat';

const event: AdminLogEvent = {
  id: 7,
  ts: '2026-12-12T10:00:00.000Z',
  appId: 'codex',
  category: 'sync',
  action: 'catalog.sync',
  level: 'warn',
  actorHash: null,
  actorMasked: null,
  target: 'warframe',
  summary: 'Catalog sync skipped 3 items',
  details: null,
  runId: 2,
  dedupeKey: null,
  count: 1,
};

const run: AdminLogRun = {
  id: 2,
  appId: 'codex',
  kind: 'catalog-sync',
  status: 'failed',
  actorHash: null,
  actorMasked: null,
  startedAt: '2026-12-12T10:00:00.000Z',
  finishedAt: '2026-12-12T10:01:05.000Z',
  heartbeatAt: null,
  summary: null,
  error: 'Upstream timed out',
};

beforeEach(async () => {
  await setLocale('en');
});

describe('admin log helpers', () => {
  it('builds query strings without empty params', () => {
    expect(
      buildAdminLogUrl('/api/admin/logs', {
        level: 'warn',
        cursor: null,
        limit: 50,
      }),
    ).toBe('/api/admin/logs?level=warn&limit=50');
    expect(buildAdminLogUrl('/api/admin/logs/runs', {})).toBe('/api/admin/logs/runs');
  });

  it('truncates long actor hashes only', () => {
    expect(truncateActor('abcdef0123456789abcdef')).toBe('abcdef…abcdef');
    expect(truncateActor('short')).toBe('short');
    expect(truncateActor(null)).toBe('');
  });

  it('formats relative times and durations', () => {
    const now = Date.parse('2026-12-12T10:05:00.000Z');
    expect(formatRelativeTime('2026-12-12T10:04:50.000Z', now)).toBe('just now');
    expect(formatRelativeTime('2026-12-12T10:00:00.000Z', now)).toBe('5 minutes ago');
    expect(formatRelativeTime('2026-12-12T08:05:00.000Z', now)).toBe('2 hours ago');
    expect(formatDuration(run.startedAt, run.finishedAt)).toBe('1m 5s');
  });

  it('filters events by level and search text', () => {
    expect(eventMatches(event, 'all', '')).toBe(true);
    expect(eventMatches(event, 'error', '')).toBe(false);
    expect(eventMatches(event, 'warn', 'CATALOG')).toBe(true);
    expect(eventMatches(event, 'warn', 'nope')).toBe(false);
    expect(runMatches(run, 'failed', 'timed out')).toBe(true);
    expect(runMatches(run, 'running', '')).toBe(false);
  });

  it('upserts live rows by id and keeps newest first', () => {
    const older = { ...event, id: 3 };
    const bumped = { ...event, count: 4 };
    const rows = upsertById(upsertById([older], event), bumped);
    expect(rows.map((row) => [row.id, row.count])).toEqual([
      [7, 4],
      [3, 1],
    ]);
    expect(appendPage(rows, [older, { ...event, id: 1 }]).map((row) => row.id)).toEqual([7, 3, 1]);
  });

  it('parses SSE messages and keeps partial input', () => {
    const { messages, rest } = parseSseBuffer(
      'retry: 5000\n\nevent: ready\ndata: {"runId":null}\n\n: ping\n\nevent: event\ndata: {"id":1}\n\nevent: run\ndata: {"id"',
    );
    expect(messages).toEqual([
      { event: 'ready', data: '{"runId":null}' },
      { event: 'event', data: '{"id":1}' },
    ]);
    expect(rest).toBe('event: run\ndata: {"id"');
  });
});

describe('admin log labels', () => {
  it('humanizes run kinds', () => {
    expect(humanizeRunKind('catalog.boot_sync')).toBe('Catalog boot sync');
    expect(humanizeRunKind('warframe-sync')).toBe('Warframe sync');
    expect(humanizeRunKind('importCatalog')).toBe('Import catalog');
    expect(humanizeRunKind('sync')).toBe('Sync');
    expect(humanizeRunKind('...')).toBe('...');
  });

  it('labels filters in plain words', () => {
    expect(levelLabel('all')).toBe('All');
    expect(levelLabel('warn')).toBe('Warning');
    expect(runStatusLabel('succeeded')).toBe('Succeeded');
    expect(runStatusLabel('failed')).toBe('Failed');
  });

  it('translates labels and relative times for German', () => {
    const now = Date.parse('2026-12-12T10:05:00.000Z');
    expect(levelLabel('warn', 'de')).toBe('Warnung');
    expect(runStatusLabel('failed', 'de')).toBe('Fehlgeschlagen');
    expect(humanizeRunKind('catalog.boot_sync', 'de')).toBe('Katalog-Sync beim Start');
    expect(humanizeRunKind('importCatalog', 'de')).toBe('Import catalog');
    expect(formatRelativeTime('2026-12-12T10:04:50.000Z', now, 'de')).toBe('gerade eben');
    expect(formatRelativeTime('2026-12-12T10:00:00.000Z', now, 'de')).toBe('vor 5 Minuten');
    expect(formatRelativeTime('2026-12-12T08:05:00.000Z', now, 'en')).toBe('2 hours ago');
  });
});
