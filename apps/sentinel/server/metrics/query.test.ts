import { afterEach, describe, expect, it } from 'vitest';

import { closeMetricsDb, getMetricsDb } from './db.ts';
import { coalesceLatestSampleFields, getAppMeta, listFleet, PM2_ABSENT_GRACE_MS, queryHttpSeries } from './query.ts';
import { notePm2Roster, rollupAndPrune, writeHttpSample, writeProcessSample } from './writer.ts';

describe('coalesceLatestSampleFields', () => {
  it('fills status and cpu from an older PM2 row when the newest is agent-only', () => {
    const merged = coalesceLatestSampleFields([
      {
        cpu: null,
        rssMb: 144,
        lagP95Ms: 2,
        elu: 0.1,
        uptimeSec: 100,
        status: null,
      },
      {
        cpu: 0.5,
        rssMb: 140,
        lagP95Ms: null,
        elu: null,
        uptimeSec: 99,
        status: 'online',
      },
    ]);
    expect(merged).toEqual({
      cpu: 0.5,
      rssMb: 144,
      lagP95Ms: 2,
      elu: 0.1,
      uptimeSec: 100,
      status: 'online',
    });
  });
});

describe('listFleet', () => {
  afterEach(() => {
    closeMetricsDb();
  });

  it('keeps PM2 online when a newer agent sample omits status', () => {
    const db = getMetricsDb();
    const now = 1_700_000_000_000;
    writeProcessSample(db, {
      kind: 'process',
      appId: 'armory',
      displayName: 'Armory',
      pm2Name: 'Armory',
      ts: now - 5_000,
      cpu: 0.2,
      rssMb: 140,
      status: 'online',
    });
    writeProcessSample(db, {
      kind: 'process',
      appId: 'armory',
      displayName: 'Armory',
      ts: now - 1_000,
      rssMb: 144,
      lagP95Ms: 3,
      elu: 0.05,
      uptimeSec: 3600,
    });

    const [app] = listFleet(db, now);
    expect(app).toMatchObject({
      id: 'armory',
      status: 'online',
      cpu: 0.2,
      rssMb: 144,
      lagP95Ms: 3,
      elu: 0.05,
      pmxModule: false,
    });
  });

  it('keeps a PM2 module flag when a later sample omits it', () => {
    const db = getMetricsDb();
    const now = 1_700_000_000_000;
    writeProcessSample(db, {
      kind: 'process',
      appId: 'armory',
      displayName: 'Armory',
      pm2Name: 'Armory',
      pmxModule: false,
      ts: now,
      status: 'online',
    });
    writeProcessSample(db, {
      kind: 'process',
      appId: 'pm2-logrotate',
      displayName: 'pm2-logrotate',
      pm2Name: 'pm2-logrotate',
      pmxModule: true,
      ts: now,
      status: 'online',
    });
    writeProcessSample(db, {
      kind: 'process',
      appId: 'pm2-logrotate',
      displayName: 'pm2-logrotate',
      ts: now + 1_000,
      rssMb: 40,
    });

    const fleet = listFleet(db, now + 1_000);
    expect(fleet.map((app) => [app.id, app.pmxModule])).toEqual([
      ['armory', false],
      ['pm2-logrotate', true],
    ]);
  });

  it('marks the hour that returned errors', () => {
    const db = getMetricsDb();
    const now = 1_700_000_000_000;
    writeProcessSample(db, {
      kind: 'process',
      appId: 'armory',
      displayName: 'Armory',
      ts: now,
      rssMb: 120,
      status: 'online',
    });
    writeHttpSample(db, {
      kind: 'http',
      appId: 'armory',
      ts: now,
      method: 'GET',
      routePattern: '/api/builds',
      statusClass: '5xx',
      count: 4,
    });

    const [app] = listFleet(db, now);
    expect(app.hours).toHaveLength(24);
    expect(app.hours.at(-1)).toMatchObject({ bad: true, errorRate: 1 });
  });

  it('does not treat 4xx as a bad hour', () => {
    const db = getMetricsDb();
    const now = 1_700_000_000_000;
    writeProcessSample(db, {
      kind: 'process',
      appId: 'armory',
      displayName: 'Armory',
      ts: now,
      rssMb: 120,
      status: 'online',
    });
    writeHttpSample(db, {
      kind: 'http',
      appId: 'armory',
      ts: now,
      method: 'GET',
      routePattern: '/api/builds',
      statusClass: '4xx',
      count: 9,
    });

    const [app] = listFleet(db, now);
    expect(app.hours.at(-1)).toMatchObject({ bad: false, errorRate: 0 });
  });

  it('hides an app missing from the PM2 roster after 48h, and HTTP traffic does not bring it back', () => {
    const db = getMetricsDb();
    const now = 1_700_000_000_000;
    writeProcessSample(db, {
      kind: 'process',
      appId: 'armory',
      displayName: 'Armory',
      pm2Name: 'Armory',
      ts: now,
      status: 'online',
    });
    writeProcessSample(db, {
      kind: 'process',
      appId: 'arsenal',
      displayName: 'Arsenal',
      pm2Name: 'Arsenal',
      ts: now,
      status: 'online',
    });

    notePm2Roster(db, ['arsenal'], now);
    notePm2Roster(db, ['arsenal'], now + 60_000);

    expect(listFleet(db, now).map((app) => app.id)).toEqual(['armory', 'arsenal']);

    const expired = now + PM2_ABSENT_GRACE_MS;
    writeHttpSample(db, {
      kind: 'http',
      appId: 'armory',
      displayName: 'Armory',
      ts: expired,
      method: 'GET',
      routePattern: '/api/builds',
      statusClass: '2xx',
      count: 1,
    });
    expect(listFleet(db, expired).map((app) => app.id)).toEqual(['arsenal']);
    expect(getAppMeta(db, 'armory', expired)).toBeNull();

    notePm2Roster(db, ['arsenal', 'armory'], expired + 1_000);
    expect(listFleet(db, expired + 1_000).map((app) => app.id)).toEqual(['armory', 'arsenal']);
    expect(getAppMeta(db, 'armory', expired + 1_000)?.displayName).toBe('Armory');
  });
});

describe('http_1h rollup', () => {
  afterEach(() => {
    closeMetricsDb();
  });

  it('backfills once, then recomputes the current hour for 7d charts', () => {
    const db = getMetricsDb();
    const now = 1_700_000_000_000;
    const http = (ts: number, statusClass: string, count: number) =>
      writeHttpSample(db, {
        kind: 'http',
        appId: 'armory',
        ts,
        method: 'GET',
        routePattern: '/api/builds',
        statusClass,
        count,
      });
    http(now - 30 * 3_600_000, '5xx', 2);
    http(now - 60_000, '2xx', 3);
    rollupAndPrune(db, now);
    http(now, '2xx', 4);
    rollupAndPrune(db, now + 60_000);

    const points = queryHttpSeries(db, 'armory', '7d', now + 60_000);
    expect(points.map((point) => [point.count, point.errorRate])).toEqual([
      [2, 1],
      [7, 0],
    ]);
  });

  it('rolls up process samples into samples_1m/samples_1h and prunes expired raw rows', () => {
    const db = getMetricsDb();
    const now = 1_700_000_000_000;
    const oldTs = now - 3 * 86_400_000; // older than raw 24h retention
    writeProcessSample(db, { kind: 'process', appId: 'armory', displayName: 'Armory', ts: oldTs, cpu: 10, rssMb: 100 });
    writeProcessSample(db, {
      kind: 'process',
      appId: 'armory',
      displayName: 'Armory',
      ts: now - 120_000,
      cpu: 20,
      rssMb: 120,
    });

    rollupAndPrune(db, now);

    expect((db.prepare('SELECT COUNT(*) AS c FROM samples_raw WHERE ts = ?').get(oldTs) as { c: number }).c).toBe(0);
    expect(
      (db.prepare('SELECT COUNT(*) AS c FROM samples_1m WHERE app_id = ?').get('armory') as { c: number }).c,
    ).toBeGreaterThanOrEqual(1);
    expect(
      (db.prepare('SELECT COUNT(*) AS c FROM samples_1h WHERE app_id = ?').get('armory') as { c: number }).c,
    ).toBeGreaterThanOrEqual(1);
  });
});
