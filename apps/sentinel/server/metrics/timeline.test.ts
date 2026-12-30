import { stubClerkTestEnv, testRouteApp, withTestAuth } from '@dark-avian-labs/server-kit/testing';
import request from 'supertest';
import { afterEach, expect, it, vi } from 'vitest';

import { jobTiming } from '../actions/client.ts';
import { closeActionsDb, getActionsDb } from '../actions/db.ts';
import { mapForgejoRun } from '../actions/map.ts';
import { upsertRun } from '../actions/writer.ts';
import { closeMetricsDb, getMetricsDb } from './db.ts';
import { concurrency, hostWindow, timelineRouter } from './timeline.ts';
import { rollupAndPrune, writeHostSample } from './writer.ts';

const hour = 3600000,
  day = 24 * hour;
const auth = withTestAuth();
afterEach(() => {
  closeMetricsDb();
  closeActionsDb();
  vi.unstubAllEnvs();
  vi.useRealTimers();
});

it('preserves host averages, peaks and gaps through pruning and repeat rollups', () => {
  const db = getMetricsDb();
  const t = Date.UTC(2026, 1, 1);
  writeHostSample(db, { ts: t, memUsedPct: 10 });
  writeHostSample(db, { ts: t + 1000, memUsedPct: 30, cpu: 12 });
  writeHostSample(db, { ts: t + 2000, memUsedPct: 50, cpu: 18 });
  writeHostSample(db, { ts: t + 32000, cpu: 0 });
  const raw = hostWindow(db, t, t + 60000, t + 60000);
  expect(raw.rows).toMatchObject([
    { bucket: t, cpu: 15, cpuPeak: 18, memory: 30 },
    { bucket: t + 30000, cpu: 0 },
  ]);
  rollupAndPrune(db, t + hour);
  rollupAndPrune(db, t + 3 * day);
  expect(hostWindow(db, t, t + day, t + 3 * day).rows).toMatchObject([
    { bucket: t, cpu: 10, cpuPeak: 18, memoryPeak: 50 },
  ]);
  rollupAndPrune(db, t + 400 * day);
  expect(hostWindow(db, t, t + day, t + 400 * day).rows).toMatchObject([{ bucket: t, cpu: 10, memory: 30 }]);
});

it('counts simultaneous local steps, excluding adjacent, queued, Windows and unknown jobs', () => {
  const job = (label: string, start: number, end: number) =>
    jobTiming({
      id: 1,
      name: 'test',
      status: 'success',
      runs_on: [label],
      steps: [{ started: new Date(start).toISOString(), stopped: new Date(end).toISOString() }],
    });
  const jobs = [
    job('build', 1, 5),
    job('light', 5, 17),
    job('build-node26', 11, 25),
    job('windows-2025', 1, 30),
    job('other', 1, 30),
    { location: 'Shockwave', start: null, end: null },
  ];
  expect(concurrency(jobs, 0, 40, 10)).toEqual([1, 2, 1, 0]);
});

it('limits history and marker writes to Sentinel admins and compares equal complete intervals', async () => {
  stubClerkTestEnv();
  const app = testRouteApp({ auth, routes: { '/api/timeline': timelineRouter }, locals: { appId: 'sentinel' } });
  const now = Math.floor(Date.now() / hour) * hour;
  const ts = now - 4 * hour;
  const range = '/api/timeline?from=' + (ts - hour) + '&to=' + now;
  const path = '/api/timeline/markers';
  const body = { ts, label: 'Memory upgrade' };
  auth.asUser('user_a', 'sentinel');
  expect((await request(app).get(range)).status).toBe(403);
  expect((await request(app).post(path).send(body)).status).toBe(403);
  auth.asAdmin('sentinel');
  expect((await request(app).post(path).send(body)).status).toBe(201);
  const db = getMetricsDb();
  for (const [offset, cpu] of [
    [-1, 10],
    [0, 90],
    [2, 20],
  ] as const)
    writeHostSample(db, { ts: ts + offset * hour, cpu });
  rollupAndPrune(db, now);
  const actions = getActionsDb();
  const run = mapForgejoRun(
    { id: 1, status: 'success', started: new Date(ts).toISOString(), stopped: new Date(ts + 30000).toISOString() },
    'org',
    'repo',
  );
  upsertRun(actions, run);
  actions
    .prepare('INSERT INTO job_snapshots VALUES(?,?,?,?,?,?,?)')
    .run(
      'org',
      'repo',
      1,
      run.updatedAt,
      'success',
      now,
      JSON.stringify([{ start: ts, end: ts + 30000, location: 'Shockwave' }]),
    );
  const timeline = await request(app).get(range);
  expect(timeline.status).toBe(200);
  expect(timeline.body.markers).toMatchObject([body]);
  expect(Math.max(...timeline.body.peaks)).toBe(1);
  const marker = path + '/' + timeline.body.markers[0].id;
  const comparison = await request(app).get(marker);
  expect(comparison.body).toMatchObject({
    before: { from: ts - 3 * hour, to: ts, cpu: 10 },
    after: { from: ts + hour, to: now, cpu: 20 },
  });
  expect((await request(app).delete(marker)).status).toBe(200);
  expect((await request(app).get(marker)).status).toBe(404);
});
