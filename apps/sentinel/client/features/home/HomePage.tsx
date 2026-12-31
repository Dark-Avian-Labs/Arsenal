import { apiFetch, useAuth } from '@dark-avian-labs/ui';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';

import { appDetailPath } from '../../app/paths';
import { describeError, responseError } from '../../i18n/apiErrors';
import { formatTime, formatUptime } from '../../i18n/format';
import { SentinelTabs } from '../shell/SentinelTabs';
import { FleetSkeleton } from '../shell/skeletons';
import { Timeline } from './Timeline';

type FleetApp = {
  id: string;
  displayName: string;
  cpu: number | null;
  rssMb: number | null;
  lagP95Ms: number | null;
  elu: number | null;
  uptimeSec: number | null;
  status: string | null;
  crashCount24h: number;
  restartCount24h: number;
  reqPerSec1h: number | null;
  errorRate1h: number | null;
  pmxModule: boolean;
  hours?: FleetHour[];
  levelMetric?: 'cpu' | 'rss';
};

type FleetHour = {
  level: number | null;
  bad: boolean;
  errorRate: number | null;
};

type HostSnapshot = {
  cpu: number | null;
  ts: number;
  load1: number | null;
  load5: number | null;
  memUsedPct: number | null;
};

function attention(a: FleetApp) {
  return a.status !== 'online' || a.crashCount24h > 0 || (a.errorRate1h ?? 0) > 0;
}
function ProcessList({ apps }: { apps: FleetApp[] }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [sort, setSort] = useState<keyof FleetApp>('displayName');
  const [desc, setDesc] = useState(false);
  const sorted = [...apps].sort((a, b) => {
    const x = a[sort],
      y = b[sort];
    if (x == null || y == null) return Number(x == null) - Number(y == null);
    return (
      (desc ? -1 : 1) * (typeof x === 'number' ? x - Number(y) : String(x).localeCompare(String(y)))
    );
  });
  const columns = [
    ['displayName', 'fleet.apps'],
    ['uptimeSec', 'monitor.uptime'],
    ['cpu', 'process.cpu'],
    ['rssMb', 'fleet.memory'],
    ['lagP95Ms', 'detail.charts.lag'],
    ['reqPerSec1h', 'detail.charts.requestRate'],
    ['errorRate1h', 'process.chart5xx'],
    ['restartCount24h', 'monitor.restarts'],
  ] as const;
  return (
    <div className="table-scroll">
      <table className="process-table">
        <thead>
          <tr>
            {columns.map(([key, label], i) => (
              <th key={key} aria-sort={sort === key ? (desc ? 'descending' : 'ascending') : 'none'}>
                <button
                  onClick={() => {
                    setSort(key);
                    setDesc(key === sort ? !desc : i !== 0);
                  }}
                >
                  {t(label)}
                  {sort === key ? (desc ? ' ↓' : ' ↑') : ''}
                </button>
              </th>
            ))}
            <th>{t('monitor.activity')}</th>
          </tr>
        </thead>
        <tbody>
          {sorted.map((a) => {
            const hours = a.hours ?? [];
            const peak = Math.max(0.01, ...hours.map((h) => h.level ?? 0));
            const up = a.status === 'online';
            return (
              <tr key={a.id} onClick={() => navigate(appDetailPath(a.id))}>
                <td>
                  <button className="process-link">
                    <strong>{a.displayName}</strong>
                    <small
                      className={
                        !a.status || a.status === 'unknown'
                          ? 'text-muted'
                          : up
                            ? 'text-success'
                            : 'text-danger'
                      }
                    >
                      ●{' '}
                      {!a.status || a.status === 'unknown'
                        ? t('monitor.unknown')
                        : up
                          ? t('process.up')
                          : t('process.down')}
                    </small>
                  </button>
                </td>
                <td>{formatUptime(a.uptimeSec)}</td>
                <td>{metricText(a.cpu, 1, '%')}</td>
                <td>{metricText(a.rssMb, 0, ' MB')}</td>
                <td>{metricText(a.lagP95Ms, 1, ' ms')}</td>
                <td>{metricText(a.reqPerSec1h, 2, '/s')}</td>
                <td className={a.errorRate1h ? 'text-danger' : ''}>
                  {metricText(a.errorRate1h == null ? null : a.errorRate1h * 100, 2, '%')}
                </td>
                <td>
                  {a.restartCount24h}
                  {a.crashCount24h > 0 && (
                    <small className="text-danger">
                      {t('process.crashes', { count: a.crashCount24h })}
                    </small>
                  )}
                </td>
                <td>
                  <div className="fleet-trend">
                    {hours.map((h, i) => (
                      <span
                        key={i}
                        title={
                          hours.length -
                          1 -
                          i +
                          'h · ' +
                          metricText(h.level, 2, a.levelMetric === 'rss' ? ' MB' : '%') +
                          (h.bad ? ' · ' + t('process.errorsThisHour') : '')
                        }
                        className={h.bad ? 'bad' : h.level == null ? 'missing' : ''}
                        style={{
                          height:
                            h.level == null ? '100%' : Math.max(8, (h.level / peak) * 100) + '%',
                        }}
                      />
                    ))}
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
function metricText(value: number | null, digits: number, suffix: string): string {
  if (value == null || !Number.isFinite(value)) return '-';
  return `${value.toFixed(digits)}${suffix}`;
}

export function HomePage() {
  const { auth } = useAuth();
  const { t } = useTranslation();
  const [apps, setApps] = useState<FleetApp[] | null>(null);
  const [host, setHost] = useState<HostSnapshot | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [updatedAt, setUpdatedAt] = useState<number | null>(null);

  useEffect(() => {
    if (auth.status !== 'authenticated') return undefined;
    let cancelled = false;

    async function load(): Promise<void> {
      try {
        const res = await apiFetch('/api/fleet');
        if (cancelled) return;
        if (res.status === 401 || res.status === 403) {
          setApps(null);
          setError(await responseError(res));
          return;
        }
        if (!res.ok) {
          throw await responseError(res);
        }
        const data = (await res.json()) as { apps: FleetApp[]; host: HostSnapshot | null };
        if (cancelled) return;
        setError(null);
        setApps(data.apps);
        setHost(data.host);
        setUpdatedAt(Date.now());
      } catch (err: unknown) {
        if (!cancelled) setError(err);
      }
    }

    void load();
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') void load();
    }, 15_000);
    const onWake = (): void => {
      if (document.visibilityState === 'visible') void load();
    };
    window.addEventListener('focus', onWake);
    document.addEventListener('visibilitychange', onWake);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
      window.removeEventListener('focus', onWake);
      document.removeEventListener('visibilitychange', onWake);
    };
  }, [auth.status]);

  const errorText = error ? describeError(error, 'fleet.loadFailed') : null;

  const [filter, setFilter] = useState(''),
    [only, setOnly] = useState(false);
  const visible =
    apps?.filter(
      (a) =>
        (!only || attention(a)) &&
        a.displayName.toLowerCase().includes(filter.trim().toLowerCase()),
    ) ?? [];
  const appRows = visible.filter((a) => !a.pmxModule);
  const moduleRows = visible.filter((a) => a.pmxModule);
  const count = apps?.filter(attention).length ?? 0;
  return (
    <div className="space-y-4">
      <SentinelTabs
        active="fleet"
        trailing={
          <>
            {updatedAt ? (
              <span className="text-muted mr-3 ml-auto text-xs">
                {t('common.updated', { time: formatTime(updatedAt) })}
              </span>
            ) : null}
          </>
        }
      />

      {errorText ? (
        <div className="error-msg" role="alert">
          {errorText}
        </div>
      ) : null}

      {!error && !apps && <FleetSkeleton chrome={false} label={t('fleet.loading')} />}
      {apps && (
        <>
          <div className="glass-shell fleet-overview">
            <h1 className={count ? 'text-warning' : ''}>
              {!apps.length
                ? t('fleet.empty')
                : count
                  ? t('monitor.attention', { count })
                  : t('monitor.ok')}
            </h1>
            {host && (
              <>
                {[
                  [t('process.cpu'), metricText(host.cpu, 1, '%')],
                  [t('fleet.memory'), metricText(host.memUsedPct, 1, '%')],
                  [t('fleet.load'), metricText(host.load1, 2, '')],
                ].map(([label, v]) => (
                  <div key={label}>
                    <small>{label}</small>
                    <strong>{v}</strong>
                  </div>
                ))}
                {Date.now() - host.ts > 90000 && (
                  <small className="text-warning">
                    {t('monitor.stale')} {formatTime(host.ts)}
                  </small>
                )}
              </>
            )}
          </div>
          <Timeline />
          <section className="glass-shell fleet-list">
            <div className="monitor-tools">
              <h2>
                {t('fleet.apps')} · {appRows.length}
              </h2>
              <input
                className="form-input"
                type="search"
                aria-label={t('app.searchPlaceholder')}
                placeholder={t('app.searchPlaceholder')}
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
              />
              <button
                className={only ? 'tab active' : 'tab'}
                aria-pressed={only}
                onClick={() => setOnly(!only)}
              >
                {t('monitor.issues')} · {count}
              </button>
            </div>
            {appRows.length > 0 && <ProcessList apps={appRows} />}
            {moduleRows.length > 0 && (
              <details open={!!filter || only || moduleRows.some(attention)}>
                <summary>PM2 · {moduleRows.length}</summary>
                <ProcessList apps={moduleRows} />
              </details>
            )}
          </section>
        </>
      )}
    </div>
  );
}
