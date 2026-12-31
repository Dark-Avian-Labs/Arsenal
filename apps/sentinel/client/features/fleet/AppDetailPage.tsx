import { apiFetch, useAuth } from '@dark-avian-labs/ui';
import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useParams, useSearchParams } from 'react-router';

import { describeError, responseError } from '../../i18n/apiErrors';
import { formatDateTime } from '../../i18n/format';
import { SentinelTabs } from '../shell/SentinelTabs';
import { AppDetailSkeleton } from '../shell/skeletons';
import { Cursor, MetricSparkline } from './MetricSparkline';

const RANGES = ['1h', '6h', '24h', '7d', '30d', 'today'] as const;

type DetailPayload = {
  app: { id: string; displayName: string; pm2Name: string | null };
  range: string;
  from: number;
  to: number;
  bucketMs: number;
  points: Array<{
    ts: number;
    cpu: number | null;
    rssMb: number | null;
    heapMb: number | null;
    heapTotalMb: number | null;
    heapExternalMb: number | null;
    lagP95Ms: number | null;
    elu: number | null;
    gcP95Ms: number | null;
  }>;
  http: Array<{
    ts: number;
    count: number;
    latencyP95Ms: number | null;
    reqPerSec: number | null;
    errorRate: number | null;
  }>;
  events: Array<{
    id: number;
    ts: number;
    kind: string;
    exitCode: number | null;
    signal: string | null;
    message: string | null;
    source: string;
  }>;
};

type ChartPoint = { ts: number; value: number | null };

function hasSeries(points: ChartPoint[]): boolean {
  return points.some((point) => point.value != null && Number.isFinite(point.value));
}

function ChartStrip({
  data,
  charts,
}: {
  data: DetailPayload;
  charts: Array<{ title: string; unit: string; points: ChartPoint[]; colorVar?: string }>;
}) {
  const visible = charts.filter((chart) => hasSeries(chart.points));
  if (visible.length === 0) return null;
  return (
    <div className="metric-strip">
      {visible.map((chart) => (
        <MetricSparkline
          key={chart.title}
          title={chart.title}
          unit={chart.unit}
          points={chart.points}
          from={data.from}
          to={data.to}
          bucketMs={data.bucketMs}
          colorVar={chart.colorVar}
        />
      ))}
    </div>
  );
}

export function AppDetailPage() {
  const { appId = '' } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const range = searchParams.get('range') || '24h';
  const { auth } = useAuth();
  const { t } = useTranslation();
  const [time, move] = useState<number | null>(null);
  const [paused, setPaused] = useState(false);
  const [data, setData] = useState<DetailPayload | null>(null);
  const [error, setError] = useState<unknown>(null);

  useEffect(() => {
    if (auth.status !== 'authenticated' || !appId) return undefined;
    let cancelled = false;

    async function load(): Promise<void> {
      try {
        const res = await apiFetch(
          `/api/fleet/${encodeURIComponent(appId)}?range=${encodeURIComponent(range)}`,
        );
        if (cancelled) return;
        if (!res.ok) {
          const failure = await responseError(res);
          if (res.status === 401 || res.status === 403 || res.status === 404) {
            setError(failure);
            return;
          }
          throw failure;
        }
        const payload = (await res.json()) as DetailPayload;
        if (cancelled) return;
        setError(null);
        setData(payload);
      } catch (err: unknown) {
        if (!cancelled) setError(err);
      }
    }

    if (paused) return;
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
  }, [appId, range, auth.status, paused]);

  const errorText = error ? describeError(error, 'detail.loadFailed') : null;

  return (
    <div className="space-y-4">
      <SentinelTabs
        active="app"
        appLabel={data?.app.displayName ?? appId}
        trailing={
          <div
            className="ml-auto flex min-w-0 flex-wrap justify-end gap-1"
            role="tablist"
            aria-label={t('common.timeRange')}
          >
            <button className="tab" onClick={() => setPaused(!paused)}>
              {t(paused ? 'monitor.resume' : 'monitor.pause')}
            </button>
            {RANGES.map((item) => (
              <button
                key={item}
                type="button"
                className={range === item ? 'tab active' : 'tab'}
                role="tab"
                aria-selected={range === item}
                onClick={() => {
                  move(null);
                  setPaused(false);
                  setSearchParams({ range: item });
                }}
              >
                {t(`ranges.${item}`)}
              </button>
            ))}
          </div>
        }
      />

      {errorText ? (
        <div className="error-msg" role="alert">
          {errorText}
        </div>
      ) : null}
      {!error && !data ? <AppDetailSkeleton chrome={false} label={t('common.loading')} /> : null}

      {data ? (
        <>
          <ProcessCharts data={data} time={time} move={move} />
          <section className="glass-shell monitor-panel">
            <h2 className="text-foreground text-lg font-semibold">{t('detail.events')}</h2>
            {data.events.length === 0 ? (
              <p className="text-muted mt-3 text-sm">{t('detail.noEvents')}</p>
            ) : (
              <ul className="event-log">
                {data.events.map((event) => {
                  const crash = event.kind.toLowerCase().includes('crash');
                  return (
                    <li key={event.id}>
                      <button
                        className="text-accent"
                        onClick={() => {
                          move(event.ts);
                          setPaused(true);
                          window.scrollTo({ top: 0 });
                        }}
                      >
                        <time dateTime={new Date(event.ts).toISOString()}>
                          {formatDateTime(event.ts)}
                        </time>
                      </button>
                      <span>
                        <span className={crash ? 'text-danger font-medium' : 'font-medium'}>
                          {event.kind}
                          {event.signal ? ` (${event.signal})` : ''}
                          {event.exitCode != null
                            ? ` ${t('detail.exit', { code: event.exitCode })}`
                            : ''}
                        </span>
                        {event.message ? (
                          <p className="text-muted text-xs">{event.message}</p>
                        ) : null}
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </>
      ) : null}
    </div>
  );
}

function ProcessCharts({
  data,
  time,
  move,
}: {
  data: DetailPayload;
  time: number | null;
  move: (ts: number | null) => void;
}) {
  const { t } = useTranslation();
  const cursor = useMemo(() => ({ time, move, events: data.events }), [data, move, time]);
  const charts = useMemo(
    () => (
      <>
        {hasSeries(data.points.map((p) => ({ ts: p.ts, value: p.cpu }))) ? (
          <MetricSparkline
            variant="hero"
            title={t('detail.charts.cpu')}
            unit="%"
            points={data.points.map((p) => ({ ts: p.ts, value: p.cpu }))}
            from={data.from}
            to={data.to}
            bucketMs={data.bucketMs}
          />
        ) : null}
        <ChartStrip
          data={data}
          charts={[
            {
              title: t('detail.charts.memory'),
              unit: 'MB',
              points: data.points.map((p) => ({ ts: p.ts, value: p.rssMb })),
            },
            {
              title: t('detail.charts.lag'),
              unit: 'ms',
              points: data.points.map((p) => ({ ts: p.ts, value: p.lagP95Ms })),
            },
          ]}
        />
        {data.http.length > 0 && <h2 className="text-lg font-semibold">{t('monitor.traffic')}</h2>}
        <ChartStrip
          data={data}
          charts={[
            {
              title: t('detail.charts.requestRate'),
              unit: 'req/s',
              points: data.http.map((p) => ({ ts: p.ts, value: p.reqPerSec })),
            },
            {
              title: t('detail.charts.errorRate'),
              unit: '%',
              colorVar: 'var(--color-danger)',
              points: data.http.map((p) => ({
                ts: p.ts,
                value: p.errorRate == null ? null : p.errorRate * 100,
              })),
            },
            {
              title: t('detail.charts.httpLatency'),
              unit: 'ms',
              points: data.http.map((p) => ({ ts: p.ts, value: p.latencyP95Ms })),
            },
          ]}
        />

        <section className="space-y-3">
          <h2 className="text-foreground text-lg font-semibold">{t('detail.process')}</h2>
          <ChartStrip
            data={data}
            charts={[
              {
                title: t('detail.charts.heapUsed'),
                unit: 'MB',
                points: data.points.map((p) => ({ ts: p.ts, value: p.heapMb })),
              },
              {
                title: t('detail.charts.heapTotal'),
                unit: 'MB',
                points: data.points.map((p) => ({ ts: p.ts, value: p.heapTotalMb })),
              },
              {
                title: t('detail.charts.heapExternal'),
                unit: 'MB',
                points: data.points.map((p) => ({ ts: p.ts, value: p.heapExternalMb })),
              },
              {
                title: t('detail.charts.elu'),
                unit: '%',
                points: data.points.map((p) => ({
                  ts: p.ts,
                  value: p.elu == null ? null : p.elu * 100,
                })),
              },
              {
                title: t('detail.charts.gc'),
                unit: 'ms',
                points: data.points.map((p) => ({ ts: p.ts, value: p.gcP95Ms })),
              },
            ]}
          />
        </section>
      </>
    ),
    [data, t],
  );
  return <Cursor.Provider value={cursor}>{charts}</Cursor.Provider>;
}
