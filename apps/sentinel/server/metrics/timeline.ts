import { requireAdmin, type SqliteDatabase } from '@dark-avian-labs/server-kit';
import { Router } from 'express';
import { z } from 'zod';

import { getActionsDb } from '../actions/db.ts';
import { jobsInRange } from '../actions/jobs.ts';
import { getPollerMeta } from '../actions/writer.ts';
import { getMetricsDb } from './db.ts';

const hour = 3600000,
  day = 24 * hour;
export const timelineRouter = Router();
timelineRouter.use(requireAdmin);

export function hostWindow(db: SqliteDatabase, from: number, to: number, now: number) {
  const raw = from >= now - 2 * day;
  const period = raw
    ? Math.max(15000, Math.ceil((to - from) / 480 / 15000) * 15000)
    : to - from > 31 * day || from < now - 365 * day
      ? day
      : hour;
  const start = raw ? from : Math.floor(from / period) * period;
  const rows = (
    raw
      ? db
          .prepare(`SELECT (CAST(ts-? AS INTEGER)/${period})*${period}+? AS bucket,AVG(cpu) cpu,MAX(cpu) cpuPeak,AVG(mem_used_pct) memory,MAX(mem_used_pct) memoryPeak,AVG(load1) load
 FROM host_raw WHERE ts>=? AND ts<? GROUP BY bucket ORDER BY bucket`)
          .all(start, start, from, to)
      : db
          .prepare(
            'SELECT ts AS bucket,cpu,cpu_peak AS cpuPeak,memory,memory_peak AS memoryPeak,load FROM host_history WHERE period=? AND ts>=? AND ts<? ORDER BY ts',
          )
          .all(period, start, to)
  ) as {
    bucket: number;
    cpu: number | null;
    cpuPeak: number | null;
    memory: number | null;
    memoryPeak: number | null;
    load: number | null;
  }[];
  return { rows, period, start };
}

export function concurrency(
  jobs: { location: string; start: number | null; end: number | null }[],
  from: number,
  to: number,
  period: number,
) {
  const edges = jobs
    .flatMap((j) =>
      j.location === 'Shockwave' &&
      j.start != null &&
      j.end != null &&
      j.start < j.end &&
      j.start < to &&
      j.end > from
        ? [
            { ts: Math.max(from, j.start), delta: 1 },
            { ts: j.end, delta: -1 },
          ]
        : [],
    )
    .sort((a, b) => a.ts - b.ts || a.delta - b.delta);
  let i = 0,
    active = 0;
  const peaks = [];
  for (let ts = from; ts < to; ts += period) {
    while (i < edges.length && edges[i]!.ts <= ts) active += edges[i++]!.delta;
    let peak = active;
    while (i < edges.length && edges[i]!.ts < ts + period) {
      active += edges[i++]!.delta;
      peak = Math.max(peak, active);
    }
    peaks.push(peak);
  }
  return peaks;
}

timelineRouter.get('/', (req, res) => {
  const now = Date.now();
  const parsed = z
    .object({ from: z.coerce.number().int().positive(), to: z.coerce.number().int().positive() })
    .safeParse(req.query);
  if (
    !parsed.success ||
    parsed.data.to <= parsed.data.from ||
    parsed.data.to - parsed.data.from > 366 * day ||
    parsed.data.to > now + 5 * 60000
  ) {
    res.status(400).json({ code: 'invalid_range' });
    return;
  }
  const { from, to } = parsed.data;
  const db = getMetricsDb(),
    actions = getActionsDb();
  const { rows, period, start } = hostWindow(db, from, to, now);
  const jobs = jobsInRange(actions, from, to);
  const peaks = concurrency(jobs, start, to, period);
  const markers = db
    .prepare('SELECT id,label,ts FROM host_markers WHERE ts BETWEEN ? AND ? ORDER BY ts DESC')
    .all(from, to);
  const coverage = actions
    .prepare(`SELECT COUNT(*) AS runs, COUNT(CASE WHEN j.status=r.status AND j.run_updated=r.updated_at THEN 1 END) AS synced FROM runs r LEFT JOIN job_snapshots j USING(owner,repo,run_id)
 WHERE COALESCE(r.started_at,r.created_at)<? AND (r.stopped_at>=? OR (r.status='running' AND r.synced_at>=?) OR r.created_at>=?)`)
    .get(to, from, from, from);
  res.json({
    from: start,
    to,
    period,
    rows,
    markers,
    peaks,
    coverage,
    jobError:
      getPollerMeta(actions, 'job_error') === '1' ||
      !!getPollerMeta(actions, 'last_poll_error') ||
      jobs.some(
        (j) =>
          ['success', 'failure', 'running'].includes(j.status) &&
          (j.start == null || j.end == null),
      ),
    lastPoll: Number(getPollerMeta(actions, 'last_poll_at')),
    jobs: to - from <= 7 * day ? jobs : null,
  });
});

timelineRouter.post('/markers', (req, res) => {
  const parsed = z
    .object({
      label: z.string().trim().min(1).max(100),
      ts: z.number().int().positive().max(Date.now()),
    })
    .safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ code: 'invalid_range' });
    return;
  }
  const { label, ts } = parsed.data;
  getMetricsDb().prepare('INSERT INTO host_markers(label,ts) VALUES(?,?)').run(label, ts);
  res.status(201).json({ ok: true });
});
timelineRouter.delete('/markers/:id', (req, res) => {
  getMetricsDb().prepare('DELETE FROM host_markers WHERE id=?').run(req.params.id);
  res.json({ ok: true });
});
timelineRouter.get('/markers/:id', (req, res) => {
  const db = getMetricsDb(),
    actions = getActionsDb();
  const marker = db.prepare('SELECT ts FROM host_markers WHERE id=?').get(req.params.id) as
    | { ts: number }
    | undefined;
  if (!marker) {
    res.status(404).json({ code: 'not_found' });
    return;
  }
  const span = req.query.days === '1' ? day : 7 * day;
  const period = Date.now() - marker.ts + span > 365 * day ? day : hour;
  // Exclude the bucket containing the change from both sides.
  const boundary = Math.floor(marker.ts / period) * period;
  const duration = Math.max(
    0,
    Math.min(span, Math.floor(Date.now() / period) * period - boundary - period),
  );
  function summary(from: number) {
    const to = from + duration;
    const host = db
      .prepare(
        `SELECT COUNT(*) AS samples, AVG(cpu) cpu, MAX(cpu_peak) cpuPeak,AVG(memory) memory,MAX(memory_peak) memoryPeak FROM host_history WHERE period=? AND ts>=? AND ts<?`,
      )
      .get(period, from, to);
    const http = db
      .prepare(
        'SELECT AVG(latency_p95_avg) latency FROM http_1h WHERE bucket_ts>=? AND bucket_ts<?',
      )
      .get(from, to);
    const ci = actions
      .prepare(
        'SELECT AVG(duration_ms) duration FROM runs WHERE started_at>=? AND started_at<? AND duration_ms IS NOT NULL',
      )
      .get(from, to);
    return Object.assign({ from, to }, host, http, ci);
  }
  res.json({ before: summary(boundary - duration), after: summary(boundary + period), period });
});
