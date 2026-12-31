import type { SqliteDatabase } from '@dark-avian-labs/server-kit';

import {
  INGEST_MAX_AGE_MS,
  type ExitEvent,
  type HttpSample,
  type ProcessSample,
} from './ingestSchema.ts';

export type HostSample = {
  ts?: number;
  cpu?: number;
  load1?: number;
  load5?: number;
  load15?: number;
  memUsedPct?: number;
  memTotalMb?: number;
  memFreeMb?: number;
};

function upsertApp(
  db: SqliteDatabase,
  appId: string,
  displayName: string | undefined,
  pm2Name: string | undefined,
  ts: number,
  pmxModule?: boolean,
): void {
  // null keeps an existing flag. Agent and HTTP samples omit it; a later PM2 poll sets 0 or 1.
  const flag = pmxModule == null ? null : pmxModule ? 1 : 0;
  db.prepare(
    `INSERT INTO apps (id, display_name, pm2_name, pmx_module, updated_at)
     VALUES (?, ?, ?, COALESCE(?, 0), ?)
     ON CONFLICT(id) DO UPDATE SET
       display_name = COALESCE(excluded.display_name, apps.display_name),
       pm2_name = COALESCE(excluded.pm2_name, apps.pm2_name),
       pmx_module = COALESCE(?, apps.pmx_module),
       updated_at = excluded.updated_at`,
  ).run(appId, displayName || appId, pm2Name ?? null, flag, ts, flag);
}

/**
 * Marks apps missing from a successful `pm2 jlist`. The row stays so a later HTTP
 * sample cannot recreate the fleet card. A later sighting clears the clock.
 * Call this only after jlist succeeds, including when the list is empty.
 */
export function notePm2Roster(
  db: SqliteDatabase,
  seenAppIds: readonly string[],
  now = Date.now(),
): void {
  const seen = new Set(seenAppIds);
  const ids = db.prepare('SELECT id FROM apps').all() as Array<{ id: string }>;
  const clear = db.prepare(
    'UPDATE apps SET pm2_absent_since = NULL WHERE id = ? AND pm2_absent_since IS NOT NULL',
  );
  const start = db.prepare(
    'UPDATE apps SET pm2_absent_since = ? WHERE id = ? AND pm2_absent_since IS NULL',
  );
  for (const row of ids) {
    if (seen.has(row.id)) clear.run(row.id);
    else start.run(now, row.id);
  }
}

export function writeProcessSample(db: SqliteDatabase, sample: ProcessSample): void {
  const ts = sample.ts && sample.ts > 0 ? Math.floor(sample.ts) : Date.now();
  upsertApp(db, sample.appId, sample.displayName, sample.pm2Name, ts, sample.pmxModule);
  db.prepare(
    `INSERT INTO samples_raw (
      app_id, ts, cpu, rss_mb, heap_mb, heap_total_mb, heap_external_mb,
      lag_p50_ms, lag_p95_ms, lag_max_ms, elu, uptime_sec, gc_p95_ms, status
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    sample.appId,
    ts,
    sample.cpu ?? null,
    sample.rssMb ?? null,
    sample.heapMb ?? null,
    sample.heapTotalMb ?? null,
    sample.heapExternalMb ?? null,
    sample.lagP50Ms ?? null,
    sample.lagP95Ms ?? null,
    sample.lagMaxMs ?? null,
    sample.elu ?? null,
    sample.uptimeSec ?? null,
    sample.gcP95Ms ?? null,
    sample.status ?? null,
  );
}

export function writeHttpSample(db: SqliteDatabase, sample: HttpSample): void {
  const ts = sample.ts && sample.ts > 0 ? Math.floor(sample.ts) : Date.now();
  upsertApp(db, sample.appId, sample.displayName, undefined, ts);
  db.prepare(
    `INSERT INTO http_raw (
      app_id, ts, method, route_pattern, status_class, count,
      latency_p50_ms, latency_p95_ms, latency_max_ms
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    sample.appId,
    ts,
    sample.method,
    sample.routePattern,
    sample.statusClass,
    sample.count,
    sample.latencyP50Ms ?? null,
    sample.latencyP95Ms ?? null,
    sample.latencyMaxMs ?? null,
  );
}

export function writeExitEvent(db: SqliteDatabase, sample: ExitEvent): void {
  const ts = sample.ts && sample.ts > 0 ? Math.floor(sample.ts) : Date.now();
  upsertApp(db, sample.appId, sample.displayName, undefined, ts);
  db.prepare(
    `INSERT INTO events (app_id, ts, kind, exit_code, signal, message, source)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    sample.appId,
    ts,
    sample.exitKind,
    sample.exitCode ?? null,
    sample.signal ?? null,
    sample.message ?? null,
    sample.source ?? 'agent',
  );
}

export function writeHostSample(db: SqliteDatabase, sample: HostSample): void {
  const ts = sample.ts && sample.ts > 0 ? Math.floor(sample.ts) : Date.now();
  db.prepare(
    `INSERT INTO host_raw (ts,cpu, load1, load5, load15, mem_used_pct, mem_total_mb, mem_free_mb)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    ts,
    sample.cpu ?? null,
    sample.load1 ?? null,
    sample.load5 ?? null,
    sample.load15 ?? null,
    sample.memUsedPct ?? null,
    sample.memTotalMb ?? null,
    sample.memFreeMb ?? null,
  );
}

export function writeIngestSamples(
  db: SqliteDatabase,
  samples: Array<ProcessSample | HttpSample | ExitEvent>,
): number {
  const tx = db.transaction((items: typeof samples) => {
    for (const sample of items) {
      if (sample.kind === 'process') writeProcessSample(db, sample);
      else if (sample.kind === 'http') writeHttpSample(db, sample);
      else writeExitEvent(db, sample);
    }
  });
  tx(samples);
  return samples.length;
}

const RAW_KEEP_MS = 48 * 60 * 60 * 1000;
const ONE_M_KEEP_MS = 14 * 24 * 60 * 60 * 1000;
const ONE_H_KEEP_MS = 90 * 24 * 60 * 60 * 1000;
const EVENTS_KEEP_MS = 90 * 24 * 60 * 60 * 1000;

const HOUR_MS = 3_600_000;
// Covers the oldest ts ingest accepts plus one 5-minute rollup interval, with slack for timer drift.
const ROLLUP_LOOKBACK_MS = INGEST_MAX_AGE_MS + 10 * 60 * 1000;

export function rollupAndPrune(db: SqliteDatabase, now = Date.now()): void {
  db.transaction(() => rollupAndPruneTx(db, now))();
}

function rollupAndPruneTx(db: SqliteDatabase, now: number): void {
  const rawCutoff = now - RAW_KEEP_MS;
  const oneMCutoff = now - ONE_M_KEEP_MS;
  const oneHCutoff = now - ONE_H_KEEP_MS;
  const eventsCutoff = now - EVENTS_KEEP_MS;
  // Hour-aligned so every 1m and 1h bucket touched is recomputed from all of its rows.
  const since = Math.floor((now - ROLLUP_LOOKBACK_MS) / HOUR_MS) * HOUR_MS;
  // An empty http_1h (first run after it was added) backfills from everything left in http_raw.
  const httpSince = db.prepare('SELECT 1 FROM http_1h LIMIT 1').get() ? since : rawCutoff;

  db.prepare(
    `INSERT INTO samples_1m (
       app_id, bucket_ts, cpu_avg, cpu_max, rss_avg, rss_max, heap_avg,
       heap_total_avg, heap_external_avg, lag_p95_avg, lag_max, elu_avg, gc_p95_avg, sample_count
     )
     SELECT
       app_id,
       (ts / 60000) * 60000 AS bucket_ts,
       AVG(cpu),
       MAX(cpu),
       AVG(rss_mb),
       MAX(rss_mb),
       AVG(heap_mb),
       AVG(heap_total_mb),
       AVG(heap_external_mb),
       AVG(lag_p95_ms),
       MAX(lag_max_ms),
       AVG(elu),
       AVG(gc_p95_ms),
       COUNT(*)
     FROM samples_raw
     WHERE ts >= ?
     GROUP BY app_id, bucket_ts
     ON CONFLICT(app_id, bucket_ts) DO UPDATE SET
       cpu_avg = excluded.cpu_avg,
       cpu_max = excluded.cpu_max,
       rss_avg = excluded.rss_avg,
       rss_max = excluded.rss_max,
       heap_avg = excluded.heap_avg,
       heap_total_avg = excluded.heap_total_avg,
       heap_external_avg = excluded.heap_external_avg,
       lag_p95_avg = excluded.lag_p95_avg,
       lag_max = excluded.lag_max,
       elu_avg = excluded.elu_avg,
       gc_p95_avg = excluded.gc_p95_avg,
       sample_count = excluded.sample_count`,
  ).run(since);

  db.prepare(
    `INSERT INTO samples_1h (
       app_id, bucket_ts, cpu_avg, cpu_max, rss_avg, rss_max, heap_avg,
       heap_total_avg, heap_external_avg, lag_p95_avg, lag_max, elu_avg, gc_p95_avg, sample_count
     )
     SELECT
       app_id,
       (bucket_ts / 3600000) * 3600000 AS bucket_ts,
       AVG(cpu_avg),
       MAX(cpu_max),
       AVG(rss_avg),
       MAX(rss_max),
       AVG(heap_avg),
       AVG(heap_total_avg),
       AVG(heap_external_avg),
       AVG(lag_p95_avg),
       MAX(lag_max),
       AVG(elu_avg),
       AVG(gc_p95_avg),
       SUM(sample_count)
     FROM samples_1m
     WHERE bucket_ts >= ?
     GROUP BY app_id, bucket_ts
     ON CONFLICT(app_id, bucket_ts) DO UPDATE SET
       cpu_avg = excluded.cpu_avg,
       cpu_max = excluded.cpu_max,
       rss_avg = excluded.rss_avg,
       rss_max = excluded.rss_max,
       heap_avg = excluded.heap_avg,
       heap_total_avg = excluded.heap_total_avg,
       heap_external_avg = excluded.heap_external_avg,
       lag_p95_avg = excluded.lag_p95_avg,
       lag_max = excluded.lag_max,
       elu_avg = excluded.elu_avg,
       gc_p95_avg = excluded.gc_p95_avg,
       sample_count = excluded.sample_count`,
  ).run(since);

  db.prepare(
    `INSERT INTO http_1h (app_id, bucket_ts, count, errors, latency_p95_avg)
     SELECT
       app_id,
       (ts / 3600000) * 3600000 AS bucket_ts,
       SUM(count),
       SUM(CASE WHEN status_class = '5xx' THEN count ELSE 0 END),
       AVG(latency_p95_ms)
     FROM http_raw
     WHERE ts >= ?
     GROUP BY app_id, bucket_ts
     ON CONFLICT(app_id, bucket_ts) DO UPDATE SET
       count = excluded.count,
       errors = excluded.errors,
       latency_p95_avg = excluded.latency_p95_avg`,
  ).run(httpSince);

  db.prepare('DELETE FROM samples_raw WHERE ts < ?').run(rawCutoff);
  db.prepare('DELETE FROM samples_1m WHERE bucket_ts < ?').run(oneMCutoff);
  db.prepare('DELETE FROM samples_1h WHERE bucket_ts < ?').run(oneHCutoff);
  db.prepare('DELETE FROM http_raw WHERE ts < ?').run(rawCutoff);
  db.prepare('DELETE FROM http_1h WHERE bucket_ts < ?').run(oneHCutoff);
  db.prepare('DELETE FROM events WHERE ts < ?').run(eventsCutoff);
  // Recompute the open buckets and backfill retained samples on the first rollup.
  for (const period of [HOUR_MS, 24 * HOUR_MS]) {
    db.prepare(`INSERT OR REPLACE INTO host_history
      SELECT (ts / ${period}) * ${period} AS bucket, ${period},AVG(cpu),MAX(cpu),
       AVG(mem_used_pct),MAX(mem_used_pct),AVG(load1)
      FROM host_raw WHERE ts >= COALESCE((SELECT MAX(ts) FROM host_history WHERE period=?),0)
      GROUP BY bucket`).run(period);
  }
  db.prepare('DELETE FROM host_history WHERE period=? AND ts<?').run(
    HOUR_MS,
    now - 365 * 24 * HOUR_MS,
  );
  db.prepare('DELETE FROM host_raw WHERE ts < ?').run(rawCutoff);
}
