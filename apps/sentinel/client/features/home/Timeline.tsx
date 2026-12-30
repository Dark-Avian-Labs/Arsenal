import { apiJson, Button, Input } from '@dark-avian-labs/ui';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useSearchParams } from 'react-router';

import { formatMs, formatShortDateTime, formatDateTime } from '../../i18n/format';
import { SentinelTabs } from '../shell/SentinelTabs';

const hour = 3600000,
  day = 24 * hour;
type Reading = {
  bucket: number;
  cpu: number | null;
  memory: number | null;
  load: number | null;
  cpuPeak: number | null;
  memoryPeak: number | null;
};
type Job = {
  owner: string;
  repo: string;
  runId: number;
  number: number;
  workflow: string;
  name: string;
  status: string;
  location: string;
  labels: string[];
  start: number | null;
  end: number | null;
};
type Marker = { id: number; ts: number; label: string };
type Series = {
  from: number;
  to: number;
  period: number;
  rows: Reading[];
  markers: Marker[];
  peaks: number[];
  jobs: Job[] | null;
  coverage: { runs: number; synced: number };
  jobError: boolean;
  lastPoll: number;
};
type Stats = Omit<Reading, 'bucket' | 'load'> & {
  from: number;
  to: number;
  samples: number;
  duration: number | null;
  latency: number | null;
};
const stamp = (ts: number) =>
  new Date(ts - new Date(ts).getTimezoneOffset() * 60000).toISOString().slice(0, 16);
const value = (n: number | null | undefined, unit = '') =>
  n == null ? '—' : n.toFixed(unit === 'ms' ? 0 : 1) + unit;

function Compare({ marker }: { marker: Marker }) {
  const { t } = useTranslation();
  const [days, setDays] = useState(7);
  const [stats, setStats] = useState<{ before: Stats; after: Stats; period: number }>();
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let alive = true;
    setStats(undefined);
    setFailed(false);
    void apiJson<typeof stats>('/api/timeline/markers/' + marker.id + '?days=' + days)
      .then((v) => {
        if (alive) setStats(v);
      })
      .catch(() => {
        if (alive) setFailed(true);
      });
    return () => {
      alive = false;
    };
  }, [marker.id, days]);
  return (
    <section className="comparison">
      <div className="monitor-tools">
        <strong>{marker.label}</strong>
        {[1, 7].map((n) => (
          <button key={n} className={days === n ? 'tab active' : 'tab'} onClick={() => setDays(n)}>
            {t('ranges.' + n + 'd')}
          </button>
        ))}
      </div>
      {failed && <p role="alert">{t('fleet.loadFailed')}</p>}
      {stats &&
        (stats.after.from === stats.after.to ? (
          <p>{t('monitor.wait')}</p>
        ) : (
          <>
            <p className="text-muted text-sm">{t('monitor.aligned')}</p>
            <div className="table-scroll">
              <table>
                <thead>
                  <tr>
                    <th />
                    {[stats.before, stats.after].map((s, i) => (
                      <th key={i}>
                        {t(i ? 'monitor.after' : 'monitor.before')}
                        <small>
                          {formatShortDateTime(s.from)} – {formatShortDateTime(s.to)} · {s.samples}/
                          {(s.to - s.from) / stats.period}
                        </small>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {(['cpu', 'cpuPeak', 'memory', 'memoryPeak', 'latency', 'duration'] as const).map(
                    (key) => (
                      <tr key={key}>
                        <th>{t('monitor.' + key)}</th>
                        {[stats.before, stats.after].map((s, i) => (
                          <td key={i}>
                            {key === 'duration' && s.duration != null
                              ? formatMs(s.duration)
                              : value(s[key], key === 'latency' ? 'ms' : '%')}
                          </td>
                        ))}
                      </tr>
                    ),
                  )}
                </tbody>
              </table>
            </div>
          </>
        ))}
    </section>
  );
}

function MarkerList({ data, refresh }: { data: Series; refresh: () => void }) {
  const { t } = useTranslation();
  const [label, setLabel] = useState(''),
    [date, setDate] = useState(() => stamp(Math.min(data.to, Date.now())));
  const [selected, setSelected] = useState<number>();
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(false);
  const marker = data.markers.find((m) => m.id === selected);
  async function change(id?: number) {
    if (id && !window.confirm(t('monitor.confirm'))) return;
    setBusy(true);
    setError(false);
    try {
      await apiJson(
        '/api/timeline/markers' + (id ? '/' + id : ''),
        id
          ? { method: 'DELETE' }
          : { method: 'POST', body: JSON.stringify({ label, ts: Date.parse(date) }) },
      );
      if (!id) setLabel('');
      refresh();
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="glass-shell monitor-panel">
      <h2>{t('monitor.changes')}</h2>
      <form
        className="monitor-tools"
        onSubmit={(e) => {
          e.preventDefault();
          void change();
        }}
      >
        <Input
          required
          maxLength={100}
          aria-label={t('monitor.note')}
          placeholder={t('monitor.note')}
          value={label}
          onChange={(e) => setLabel(e.target.value)}
        />
        <Input
          required
          aria-label={t('forgejo.columns.when')}
          type="datetime-local"
          value={date}
          min={stamp(data.from)}
          max={stamp(Math.min(Date.now(), data.to))}
          onChange={(e) => setDate(e.target.value)}
        />
        <Button type="submit" variant="accent" disabled={busy || !label.trim()}>
          {t('monitor.add')}
        </Button>
      </form>
      {error && <p role="alert">{t('monitor.saveError')}</p>}
      {data.markers.map((m) => (
        <div className="marker-row" key={m.id}>
          <button
            onClick={() => setSelected(selected === m.id ? undefined : m.id)}
            aria-expanded={m === marker}
          >
            <time>{formatShortDateTime(m.ts)}</time>
            {m.label}
            <span>{t('monitor.compare')}</span>
          </button>
          <button
            disabled={busy}
            aria-label={t('monitor.remove') + ' ' + m.label}
            onClick={() => void change(m.id)}
          >
            ×
          </button>
        </div>
      ))}
      {marker && <Compare key={marker.id} marker={marker} />}
    </section>
  );
}

function Traces({ data, run }: { data: Series; run: string | null }) {
  const { t } = useTranslation();
  const [selected, setSelected] = useState<number | null>(null);
  const [pin, setPin] = useState(false);
  const { from, to, period, peaks } = data;
  const jobs = data.jobs ?? [];
  const count = peaks.length;
  const samples = new Map(data.rows.map((row) => [row.bucket, row]));
  const slots = peaks.map((_, i) => samples.get(from + i * period));
  const index =
    selected == null
      ? null
      : Math.max(0, Math.min(count - 1, Math.floor((selected - from) / period)));
  const current = index ?? count - 1;
  function setIndex(i: number | null) {
    setSelected(i == null ? null : from + (i + 0.5) * period);
  }
  function locate(e: { currentTarget: HTMLDivElement; clientX: number }) {
    const r = e.currentTarget.getBoundingClientRect();
    setIndex(
      Math.max(0, Math.min(count - 1, Math.floor((count * (e.clientX - r.left)) / r.width))),
    );
  }
  const ts = from + current * period;
  const left = (time: number) => (100 * (time - from)) / (to - from);
  const pos = (i: number) => (100 * (i + 0.5)) / count;
  const matches = (j: Job) => j.owner + '/' + j.repo + '/' + j.runId === run;
  const overlaps = (j: Job) =>
    j.start != null && j.end != null && j.start < Math.min(to, ts + period) && j.end > ts;
  const show = run ? jobs.filter(matches) : index == null ? [] : jobs.filter(overlaps);
  const other = run
    ? jobs.filter(
        (j) =>
          !matches(j) &&
          show.some(
            (s) =>
              s.start != null &&
              s.end != null &&
              j.start != null &&
              j.end != null &&
              j.start < s.end &&
              j.end > s.start,
          ),
      )
    : [];
  const known =
    data.lastPoll > 0 &&
    data.lastPoll >= to - 180000 &&
    data.coverage.synced === data.coverage.runs &&
    !data.jobError;
  const rows = [
    {
      name: t('process.cpu'),
      unit: '%',
      values: slots.map((r) => r?.cpu),
      color: 'var(--color-accent)',
    },
    {
      name: t('fleet.memory'),
      unit: '%',
      values: slots.map((r) => r?.memory),
      color: 'var(--color-rarity-teal)',
    },
    {
      name: t('fleet.load'),
      unit: '',
      values: slots.map((r) => r?.load),
      color: 'var(--color-rarity-blue)',
    },
    {
      name: t('monitor.jobs'),
      unit: '',
      values: peaks.map(
        (n, i) =>
          n ||
          (known &&
          from + i * period > data.lastPoll - 180 * day &&
          from + i * period <= data.lastPoll
            ? 0
            : null),
      ),
      color: 'var(--color-warning)',
    },
  ];
  return (
    <>
      <div className="trace-caption">
        <strong>{formatShortDateTime(index == null ? to : ts)}</strong>
        <span>
          {pin ? (
            <button
              onClick={() => {
                setPin(false);
                setIndex(null);
              }}
            >
              {t('monitor.release')} ×
            </button>
          ) : (
            t('monitor.inspect')
          )}
        </span>
      </div>
      <div className="trace-grid">
        {rows.map(({ name, values, color, unit }, k) => {
          const max = Math.max(...values.map((v) => v ?? 0), 0.01);
          const points = values
            .map((v, i) =>
              v == null
                ? ''
                : (values[i - 1] == null ? 'M' : 'L') +
                  pos(i) * 10 +
                  ' ' +
                  (55 - (50 * v) / max) +
                  (values[i - 1] == null && values[i + 1] == null ? 'h.01' : ''),
            )
            .join(' ');
          const n = values[current];
          return (
            <div key={name} className="trace-row">
              <div>
                <small>{name}</small>
                <strong>{k === 3 ? (n ?? '—') : value(n, unit)}</strong>
                {k < 2 && (
                  <small>
                    {t('monitor.peak')}{' '}
                    {value(k === 0 ? slots[current]?.cpuPeak : slots[current]?.memoryPeak, '%')}
                  </small>
                )}
              </div>
              <svg viewBox="0 0 1000 60" preserveAspectRatio="none" aria-label={name} role="img">
                {k === 3 ? (
                  values.map((v, i) =>
                    v == null ? null : (
                      <rect
                        key={i}
                        x={(i * 1000) / count}
                        y={55 - (50 * v) / max}
                        width={1000 / count}
                        height={1 + (50 * v) / max}
                        fill={color}
                      />
                    ),
                  )
                ) : (
                  <path
                    d={points}
                    fill="none"
                    stroke={color}
                    strokeWidth="2"
                    strokeLinecap="round"
                    vectorEffect="non-scaling-stroke"
                  />
                )}
              </svg>
            </div>
          );
        })}
        <div
          className="trace-target"
          role="slider"
          aria-label={t('common.timeRange')}
          tabIndex={0}
          aria-valuemin={0}
          aria-valuemax={count - 1}
          aria-valuenow={current}
          aria-valuetext={formatDateTime(ts)}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              setPin(false);
              setIndex(null);
            } else if (['ArrowRight', 'ArrowLeft'].includes(e.key)) {
              e.preventDefault();
              setPin(true);
              setIndex(
                Math.max(0, Math.min(count - 1, current + (e.key === 'ArrowRight' ? 1 : -1))),
              );
            }
          }}
          onPointerMove={(e) => {
            if (!pin) locate(e);
          }}
          onPointerLeave={() => {
            if (!pin) setIndex(null);
          }}
          onClick={(e) => {
            locate(e);
            setPin(true);
          }}
        >
          {data.markers.map((m) => (
            <i key={m.id} title={m.label} style={{ left: left(m.ts) + '%' }} />
          ))}
          {index != null && <b style={{ left: pos(current) + '%' }} />}
        </div>
      </div>
      <div className="trace-axis">
        <span>{formatShortDateTime(from)}</span>
        <span>{formatShortDateTime(to)}</span>
      </div>
      {!data.rows.length && <p>{t('chart.noData')}</p>}
      {!known && (
        <p className="text-muted text-sm">
          {t('monitor.partial', { done: data.coverage.synced, total: data.coverage.runs })}
        </p>
      )}
      {index != null && data.jobs == null && (
        <Link className="text-accent" to={'/history?at=' + ts + '&window=' + period}>
          {t('monitor.zoom')}
        </Link>
      )}
      {index != null && !run && !show.length && data.jobs != null && (
        <p className="text-muted text-sm">{t('monitor.empty')}</p>
      )}
      {run && <small>{t('monitor.timing')}</small>}
      {run && !show.length && <p>{t('monitor.pending')}</p>}
      {[show, other].map((group, i) =>
        group.length ? (
          <div key={i} className="job-list">
            <h3>{t(i ? 'monitor.parallel' : run ? 'monitor.tasks' : 'monitor.active')}</h3>
            {group.map((j, n) => {
              const start = j.start,
                end = j.end;
              return (
                <div key={n} className="job-line">
                  <div>
                    <strong>
                      {j.repo} #{j.number} · {j.name}
                    </strong>
                    <small>
                      {j.location === 'unknown' ? t('monitor.unknown') : j.location} ·{' '}
                      {j.labels.join(', ')} · {j.status}
                    </small>
                  </div>
                  <div className="job-track">
                    {start != null && end != null && end > start && (
                      <span
                        title={formatDateTime(start) + ' – ' + formatDateTime(end)}
                        style={{
                          left: Math.max(0, left(start)) + '%',
                          width:
                            Math.max(0, Math.min(100, left(end)) - Math.max(0, left(start))) + '%',
                        }}
                      />
                    )}
                  </div>
                  <span>
                    {start != null && end != null && end > start ? formatMs(end - start) : '—'}
                  </span>
                  {!matches(j) && start != null && (
                    <Link className="text-accent" to={runLink(j, start, end)}>
                      {j.workflow} ↗
                    </Link>
                  )}
                </div>
              );
            })}
          </div>
        ) : null,
      )}
    </>
  );
}
export function runLink(
  run: { owner: string; repo: string; runId: number },
  start: number,
  end: number | null,
) {
  return (
    '/history?' +
    new URLSearchParams({
      run: run.owner + '/' + run.repo + '/' + run.runId,
      at: String(start),
      end: String(end && end > start ? end : 0),
    })
  );
}

export function Timeline({ history = false }: { history?: boolean }) {
  const { t } = useTranslation();
  const [params, setParams] = useSearchParams();
  const requested = Number(params.get('at'));
  const at = history && requested > 0 && requested <= Date.now() ? requested : 0;
  const windowSize = Number(params.get('window')) === day ? day : hour;
  const run = at ? params.get('run') : null;
  const [span, setSpan] = useState(history ? 7 * day : day);
  const [version, setVersion] = useState(0);
  const [data, setData] = useState<Series>();
  const [error, setError] = useState(false);
  const [paused, setPaused] = useState(false);
  const end = Number(params.get('end'));
  const dateLimit = Number(params.get('until'));
  const until = history && dateLimit > 0 && dateLimit <= Date.now() ? dateLimit : 0;
  const selectedRun = data?.jobs?.find((j) => j.owner + '/' + j.repo + '/' + j.runId === run);
  useEffect(() => {
    let alive = true;
    async function load() {
      const now = until || Date.now();
      const from = at ? at - (run ? 60000 : 0) : now - span;
      const to = at ? Math.min(now, run ? (end > at ? end + 60000 : now) : at + windowSize) : now;
      try {
        const result = await apiJson<Series>('/api/timeline?from=' + from + '&to=' + to);
        if (alive) {
          setData(result);
          setError(false);
        }
      } catch {
        if (alive) {
          setData(undefined);
          setError(true);
        }
      }
    }
    void load();
    const timer = window.setInterval(() => {
      if (!document.hidden && !paused && (!at || (run && !end)) && !until) void load();
    }, 60000);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, [span, version, at, end, run, paused, until, windowSize]);
  return (
    <>
      <section className="glass-shell monitor-panel">
        <div className="monitor-tools">
          <h2>
            {selectedRun
              ? selectedRun.repo + ' · ' + selectedRun.workflow + ' #' + selectedRun.number
              : run || t('monitor.host')}
          </h2>
          {(history
            ? [hour, 6 * hour, day, 7 * day, 30 * day, 90 * day, 365 * day]
            : [hour, 6 * hour, day]
          ).map((n) => (
            <button
              key={n}
              className={span === n && !at ? 'tab active' : 'tab'}
              onClick={() => {
                if (at) setParams({});
                setSpan(n);
              }}
            >
              {t('ranges.' + (n < day ? n / hour + 'h' : n === day ? '24h' : n / day + 'd'))}
            </button>
          ))}
          {history && !at && (
            <input
              className="form-input"
              type="date"
              aria-label={t('monitor.until')}
              title={t('monitor.until')}
              max={stamp(Date.now()).slice(0, 10)}
              value={stamp(until ? until - 1 : Date.now()).slice(0, 10)}
              onChange={(e) => {
                const date = new Date(e.target.value + 'T00:00:00');
                if (!Number.isFinite(date.getTime())) return;
                date.setDate(date.getDate() + 1);
                setParams(date.getTime() >= Date.now() ? {} : { until: String(date.getTime()) });
              }}
            />
          )}
          {until > 0 && (
            <button className="tab" onClick={() => setParams({})}>
              {t('ranges.today')}
            </button>
          )}
          {!at && !until && (
            <button className="tab" onClick={() => setPaused(!paused)}>
              {t(paused ? 'monitor.resume' : 'monitor.pause')}
            </button>
          )}
        </div>
        {error && <p role="alert">{t('fleet.loadFailed')}</p>}
        {data ? (
          <Traces key={span + ':' + at + run + ':' + until} data={data} run={run} />
        ) : (
          !error && t('common.loading')
        )}
      </section>
      {history && data && !run && (
        <MarkerList key={until + ':' + at} data={data} refresh={() => setVersion((v) => v + 1)} />
      )}
    </>
  );
}
export function HistoryPage() {
  return (
    <div className="space-y-4">
      <SentinelTabs active="history" />
      <Timeline history />
    </div>
  );
}
