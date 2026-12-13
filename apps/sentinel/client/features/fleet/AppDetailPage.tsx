import { apiFetch, useAuth } from '@dark-avian-labs/ui';
import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useParams, useSearchParams } from 'react-router';

import { describeError, responseError } from '../../i18n/apiErrors';
import { formatDateTime, formatShortDateTime } from '../../i18n/format';
import { SentinelTabs } from '../shell/SentinelTabs';
import { AppDetailSkeleton } from '../shell/skeletons';
import { MetricSparkline } from './MetricSparkline';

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

type RangeTone = 'empty' | 'low' | 'steady' | 'high' | 'bad';

function RangeMap({ data }: { data: DetailPayload }) {
  const { t } = useTranslation();
  const cells = useMemo(() => {
    const useCpu = data.points.some((point) => point.cpu != null);
    const samples = data.points.filter((point) => (useCpu ? point.cpu : point.rssMb) != null);
    if (samples.length === 0) return [];
    const start = data.points[0]!.ts;
    const end = data.points[data.points.length - 1]!.ts;
    const count = Math.min(36, Math.max(12, Math.round(samples.length / 2)));
    const span = Math.max(end - start, 1);
    const bucket = span / count;
    const draft = Array.from({ length: count }, (_, index) => {
      const from = start + index * bucket;
      const to = index === count - 1 ? end + 1 : from + bucket;
      const cpus = data.points
        .filter((point) => point.ts >= from && point.ts < to)
        .map((point) => (useCpu ? point.cpu : point.rssMb))
        .filter((value): value is number => value != null);
      const bad =
        data.http.some(
          (point) => point.ts >= from && point.ts < to && (point.errorRate ?? 0) > 0,
        ) ||
        data.events.some(
          (event) =>
            event.ts >= from && event.ts < to && event.kind.toLowerCase().includes('crash'),
        );
      const cpu = cpus.length ? cpus.reduce((sum, value) => sum + value, 0) / cpus.length : null;
      return { from, cpu, bad };
    });
    const low = useCpu ? 10 : 128;
    const high = useCpu ? 40 : 512;
    return draft.map((cell) => {
      let tone: RangeTone = 'empty';
      if (cell.bad) tone = 'bad';
      else if (cell.cpu == null) tone = 'empty';
      else if (cell.cpu >= high) tone = 'high';
      else if (cell.cpu >= low) tone = 'steady';
      else tone = 'low';
      const when = formatShortDateTime(cell.from);
      const title =
        cell.cpu == null
          ? when
          : t(cell.bad ? 'detail.cellTitleErrors' : 'detail.cellTitle', {
              when,
              label: useCpu ? t('detail.charts.cpu') : t('detail.charts.memory'),
              value: cell.cpu.toFixed(1),
              unit: useCpu ? '%' : ' MB',
            });
      return { from: cell.from, tone, title };
    });
  }, [data, t]);

  if (cells.length === 0) return null;
  const start = new Date(data.points[0]!.ts);
  const end = new Date(data.points[data.points.length - 1]!.ts);
  const time = (date: Date) => formatShortDateTime(date.getTime());

  return (
    <div className="range-map">
      <div className="range-map__cells" role="img" aria-label={t('detail.rangeMapLabel')}>
        {cells.map((cell) => (
          <span key={cell.from} className={`range-map__cell is-${cell.tone}`} title={cell.title} />
        ))}
      </div>
      <div className="range-map__scale">
        <span>{time(start)}</span>
        <span>{time(end)}</span>
      </div>
    </div>
  );
}

export function AppDetailPage() {
  const { appId = '' } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const range = searchParams.get('range') || '24h';
  const { auth } = useAuth();
  const { t } = useTranslation();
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
  }, [appId, range, auth.status]);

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
            {RANGES.map((item) => (
              <button
                key={item}
                type="button"
                className={range === item ? 'tab active' : 'tab'}
                role="tab"
                aria-selected={range === item}
                onClick={() => setSearchParams({ range: item })}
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
          <RangeMap data={data} />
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

          <section>
            <h2 className="text-foreground text-lg font-semibold">{t('detail.events')}</h2>
            {data.events.length === 0 ? (
              <p className="text-muted mt-3 text-sm">{t('detail.noEvents')}</p>
            ) : (
              <ul className="event-log">
                {data.events.map((event) => {
                  const crash = event.kind.toLowerCase().includes('crash');
                  return (
                    <li key={event.id}>
                      <time dateTime={new Date(event.ts).toISOString()}>
                        {formatDateTime(event.ts)}
                      </time>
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
