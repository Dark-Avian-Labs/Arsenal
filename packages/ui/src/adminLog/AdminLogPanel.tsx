import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';

import { apiFetch, apiJson } from '../api/apiFetch';
import { Bones, PageSkeleton } from '../components/PageSkeleton';
import { useLocale, useUiTranslation } from '../i18n/instance';
import { translateApiError } from '../i18n/translateApiError';
import {
  ADMIN_LOG_LEVELS,
  ADMIN_LOG_PAGE_SIZE,
  ADMIN_RUN_STATUSES,
  actorLabel,
  appendPage,
  buildAdminLogUrl,
  eventMatches,
  formatDetails,
  formatDuration,
  formatRelativeTime,
  formatTimestamp,
  hasDetails,
  humanizeRunKind,
  levelLabel,
  parseSseBuffer,
  runStatusLabel,
  runMatches,
  upsertById,
  type AdminLogEvent,
  type AdminLogLevel,
  type AdminLogLevelFilter,
  type AdminLogPage,
  type AdminLogRun,
  type AdminLogRunStatus,
  type AdminLogRunStatusFilter,
} from './adminLogFormat';

export interface AdminLogPanelProps {
  /** Base of the server-kit admin log router. */
  endpoint?: string;
  /** Panel heading, also used as its accessible name. Defaults to the translated "Logs". */
  title?: string;
  /** Keeps the title as the accessible name but skips the visible heading (the page already has one). */
  hideTitle?: boolean;
  /** Show the Runs tab next to Events. */
  showRuns?: boolean;
  /** Follow GET <endpoint>/stream for live updates. */
  live?: boolean;
  className?: string;
}

type Tab = 'events' | 'runs';
type LiveState = 'off' | 'connecting' | 'live' | 'reconnecting' | 'offline';

const RETRY_MS = 5_000;
const TONE: Record<AdminLogLevel | AdminLogRunStatus, string> = {
  info: 'var(--color-info)',
  warn: 'var(--color-warning)',
  error: 'var(--color-danger)',
  running: 'var(--color-accent)',
  succeeded: 'var(--color-success)',
  failed: 'var(--color-danger)',
};

function errorText(error: unknown): string {
  return translateApiError(error, undefined, { fallbackKey: 'ui:adminLog.loadFailed' });
}

function Badge({ tone, children }: { tone: string; children: ReactNode }) {
  return (
    <span
      className="rounded-ui inline-flex shrink-0 items-center px-1.5 py-0.5 text-[11px] leading-none font-semibold uppercase"
      style={{
        color: tone,
        background: 'color-mix(in oklab, ' + tone + ' 15%, transparent)',
      }}
    >
      {children}
    </span>
  );
}

function Time({ ts, now }: { ts: string; now: number }) {
  const locale = useLocale();
  return (
    <time className="text-muted shrink-0 text-xs" dateTime={ts} title={formatTimestamp(ts)}>
      {formatRelativeTime(ts, now, locale)}
    </time>
  );
}

function Json({ value }: { value: unknown }) {
  return (
    <pre className="rounded-ui mt-1 max-h-72 overflow-auto bg-[var(--color-surface-thead)] p-2 font-mono text-xs whitespace-pre-wrap">
      {formatDetails(value)}
    </pre>
  );
}

function EventRow({ event, now }: { event: AdminLogEvent; now: number }) {
  const { t } = useUiTranslation();
  const actor = actorLabel(event);
  return (
    <li className="py-2">
      <div className="flex items-start gap-2 text-sm">
        <Badge tone={TONE[event.level]}>{levelLabel(event.level)}</Badge>
        <span className="min-w-0 flex-1 break-words">{event.summary}</span>
        {event.count > 1 ? (
          <span
            className="text-muted shrink-0 text-xs"
            title={t('adminLog.occurrences', { count: event.count })}
          >
            ×{event.count}
          </span>
        ) : null}
        <Time ts={event.ts} now={now} />
      </div>
      {event.target ? (
        <p className="text-muted mt-0.5 text-xs break-words">{event.target}</p>
      ) : null}
      <details className="mt-1">
        <summary className="text-muted cursor-pointer text-xs">{t('adminLog.details')}</summary>
        <dl className="text-muted mt-1 grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-0.5 text-xs">
          <dt>{t('adminLog.event')}</dt>
          <dd className="font-mono break-all">
            {event.category}/{event.action}
          </dd>
          {actor ? (
            <>
              <dt>{t('adminLog.actor')}</dt>
              <dd className="font-mono break-all" title={event.actorHash ?? undefined}>
                {actor}
              </dd>
            </>
          ) : null}
          {event.runId !== null ? (
            <>
              <dt>{t('adminLog.run')}</dt>
              <dd>#{event.runId}</dd>
            </>
          ) : null}
        </dl>
        {hasDetails(event.details) ? <Json value={event.details} /> : null}
      </details>
    </li>
  );
}

function RunDetails({ endpoint, run, now }: { endpoint: string; run: AdminLogRun; now: number }) {
  const { t } = useUiTranslation();
  const [events, setEvents] = useState<AdminLogEvent[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const actor = actorLabel(run);

  useEffect(() => {
    let cancelled = false;
    apiJson<AdminLogPage<AdminLogEvent>>(buildAdminLogUrl(endpoint, { runId: run.id, limit: 200 }))
      .then((page) => {
        if (!cancelled) setEvents(page.items);
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(errorText(err));
      });
    return () => {
      cancelled = true;
    };
  }, [endpoint, run.id, run.status]);

  return (
    <div className="mt-2 space-y-2 border-l border-[var(--color-glass-border)] pl-3">
      <dl className="text-muted grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-0.5 text-xs">
        <dt>{t('adminLog.kind')}</dt>
        <dd className="font-mono break-all">{run.kind}</dd>
        {actor ? (
          <>
            <dt>{t('adminLog.startedBy')}</dt>
            <dd className="font-mono break-all" title={run.actorHash ?? undefined}>
              {actor}
            </dd>
          </>
        ) : null}
      </dl>
      {run.error ? <p className="text-danger text-sm">{run.error}</p> : null}
      {hasDetails(run.summary) ? <Json value={run.summary} /> : null}
      {error ? <p className="text-danger text-sm">{error}</p> : null}
      {events === null && !error ? (
        <p className="text-muted text-xs">{t('common.loading')}</p>
      ) : null}
      {events?.length === 0 ? <p className="text-muted text-xs">{t('adminLog.noEvents')}</p> : null}
      {events && events.length > 0 ? (
        <ul className="divide-y divide-[var(--color-glass-divider)]">
          {events.map((event) => (
            <EventRow key={event.id} event={event} now={now} />
          ))}
        </ul>
      ) : null}
    </div>
  );
}

function RunRow({ endpoint, run, now }: { endpoint: string; run: AdminLogRun; now: number }) {
  const [open, setOpen] = useState(false);
  const locale = useLocale();
  return (
    <li className="py-2">
      <details onToggle={(event) => setOpen(event.currentTarget.open)}>
        <summary className="flex cursor-pointer items-center gap-2 text-sm">
          <Badge tone={TONE[run.status]}>{runStatusLabel(run.status, locale)}</Badge>
          <span className="min-w-0 flex-1 truncate" title={run.kind}>
            {humanizeRunKind(run.kind, locale)}{' '}
            <span className="text-muted text-xs">#{run.id}</span>
          </span>
          <span className="text-muted shrink-0 text-xs">
            {formatDuration(run.startedAt, run.finishedAt, now)}
          </span>
          <Time ts={run.startedAt} now={now} />
        </summary>
        {open ? <RunDetails endpoint={endpoint} run={run} now={now} /> : null}
      </details>
    </li>
  );
}

function Segmented<T extends string>({
  label,
  value,
  options,
  optionLabel,
  onChange,
}: {
  label: string;
  value: T;
  options: readonly T[];
  optionLabel: (option: T) => string;
  onChange: (value: T) => void;
}) {
  return (
    <div className="flex flex-wrap gap-1" role="group" aria-label={label}>
      {options.map((option) => (
        <button
          key={option}
          type="button"
          className={'btn ' + (option === value ? 'btn-accent' : 'btn-secondary')}
          aria-pressed={option === value}
          onClick={() => onChange(option)}
        >
          {optionLabel(option)}
        </button>
      ))}
    </div>
  );
}

export function AdminLogPanel({
  endpoint = '/api/admin/logs',
  title: titleProp,
  hideTitle = false,
  showRuns = true,
  live = true,
  className,
}: AdminLogPanelProps) {
  const { t } = useUiTranslation();
  const locale = useLocale();
  const title = titleProp ?? t('adminLog.title');
  const base = endpoint.replace(/\/+$/, '');
  const [tab, setTab] = useState<Tab>('events');
  const [level, setLevel] = useState<AdminLogLevelFilter>('all');
  const [status, setStatus] = useState<AdminLogRunStatusFilter>('all');
  const [search, setSearch] = useState('');
  const [events, setEvents] = useState<AdminLogEvent[]>([]);
  const [runs, setRuns] = useState<AdminLogRun[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [liveState, setLiveState] = useState<LiveState>(live ? 'connecting' : 'off');
  const [now, setNow] = useState(() => Date.now());
  const requestId = useRef(0);
  const loadRef = useRef<() => Promise<void>>(() => Promise.resolve());
  const levelRef = useRef(level);
  const statusRef = useRef(status);
  levelRef.current = level;
  statusRef.current = status;

  const activeTab: Tab = showRuns ? tab : 'events';

  const load = useCallback(
    async (more: string | null = null) => {
      const id = ++requestId.current;
      setLoading(true);
      setError(null);
      try {
        if (activeTab === 'events') {
          const page = await apiJson<AdminLogPage<AdminLogEvent>>(
            buildAdminLogUrl(base, {
              level: level === 'all' ? null : level,
              limit: ADMIN_LOG_PAGE_SIZE,
              cursor: more,
            }),
          );
          if (id !== requestId.current) return;
          setEvents((rows) => (more ? appendPage(rows, page.items) : page.items));
          setCursor(page.nextCursor);
        } else {
          const page = await apiJson<AdminLogPage<AdminLogRun>>(
            buildAdminLogUrl(base + '/runs', {
              status: status === 'all' ? null : status,
              limit: ADMIN_LOG_PAGE_SIZE,
              cursor: more,
            }),
          );
          if (id !== requestId.current) return;
          setRuns((rows) => (more ? appendPage(rows, page.items) : page.items));
          setCursor(page.nextCursor);
        }
        setNow(Date.now());
      } catch (err) {
        if (id === requestId.current) setError(errorText(err));
      } finally {
        if (id === requestId.current) setLoading(false);
      }
    },
    [activeTab, base, level, status],
  );

  loadRef.current = () => load();

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!live) {
      setLiveState('off');
      return;
    }
    const controller = new AbortController();
    let retry: number | undefined;
    let wasLive = false;

    const handle = (name: string, data: string) => {
      if (name === 'ready') {
        // Events that arrived while the stream was down are only available by reloading.
        if (wasLive) void loadRef.current();
        wasLive = true;
        setLiveState('live');
        return;
      }
      let payload: unknown;
      try {
        payload = JSON.parse(data);
      } catch {
        return;
      }
      if (name === 'event') {
        const event = payload as AdminLogEvent;
        if (eventMatches(event, levelRef.current, '')) setEvents((rows) => upsertById(rows, event));
      } else if (name === 'run') {
        const run = payload as AdminLogRun;
        if (runMatches(run, statusRef.current, '')) setRuns((rows) => upsertById(rows, run));
      }
    };

    const connect = async () => {
      try {
        const res = await apiFetch(base + '/stream', {
          headers: { Accept: 'text/event-stream' },
          signal: controller.signal,
        });
        if (res.status === 401 || res.status === 403 || res.status === 404) {
          setLiveState('offline');
          return;
        }
        if (!res.ok || !res.body) throw new Error('stream failed');
        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const parsed = parseSseBuffer(buffer);
          buffer = parsed.rest;
          for (const message of parsed.messages) handle(message.event, message.data);
        }
      } catch {
        if (controller.signal.aborted) return;
      }
      if (controller.signal.aborted) return;
      setLiveState(wasLive ? 'reconnecting' : 'offline');
      retry = window.setTimeout(() => void connect(), RETRY_MS);
    };

    setLiveState('connecting');
    void connect();
    return () => {
      controller.abort();
      window.clearTimeout(retry);
    };
  }, [base, live]);

  const visibleEvents = events.filter((event) => eventMatches(event, level, search));
  const visibleRuns = runs.filter((run) => runMatches(run, status, search));
  const rows = activeTab === 'events' ? visibleEvents.length : visibleRuns.length;
  const classes = ['glass-surface space-y-3 p-4 sm:p-6'];
  if (className) classes.push(className);

  return (
    <section className={classes.join(' ')} aria-label={title}>
      <div className="flex flex-wrap items-center gap-3">
        {hideTitle ? null : <h2 className="text-lg font-semibold">{title}</h2>}
        {showRuns ? (
          <div
            className="tabs mb-0 bg-transparent"
            role="tablist"
            aria-label={t('adminLog.logType')}
          >
            {(['events', 'runs'] as const).map((value) => (
              <button
                key={value}
                type="button"
                role="tab"
                aria-selected={activeTab === value}
                className={
                  'tab' +
                  (activeTab === value
                    ? ' active bg-[var(--color-accent-weak)] text-[var(--color-accent)]'
                    : '')
                }
                onClick={() => {
                  setCursor(null);
                  setTab(value);
                }}
              >
                {t('adminLog.tabs.' + value)}
              </button>
            ))}
          </div>
        ) : null}
        <div className="ml-auto flex items-center gap-3">
          {liveState === 'live' ? (
            <span
              className="text-sm text-[var(--color-success)]"
              role="status"
              title={t('adminLog.liveTitle')}
            >
              ● {t('adminLog.live')}
            </span>
          ) : null}
          {liveState === 'connecting' ? (
            <span className="text-muted text-sm" role="status">
              {t('adminLog.connecting')}
            </span>
          ) : null}
          {liveState === 'reconnecting' ? (
            <span
              className="text-sm text-[var(--color-warning)]"
              role="status"
              title={t('adminLog.reconnectingTitle')}
            >
              {t('adminLog.reconnecting')}
            </span>
          ) : null}
          {liveState === 'offline' ? (
            <span className="text-muted text-sm" role="status" title={t('adminLog.offlineTitle')}>
              {t('adminLog.offline')}
            </span>
          ) : null}
          <button
            type="button"
            className="btn btn-secondary"
            disabled={loading}
            onClick={() => void load()}
          >
            {t('adminLog.refresh')}
          </button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {activeTab === 'events' ? (
          <Segmented
            label={t('adminLog.level')}
            value={level}
            options={['all', ...ADMIN_LOG_LEVELS] as const}
            optionLabel={(option) => levelLabel(option, locale)}
            onChange={setLevel}
          />
        ) : (
          <Segmented
            label={t('adminLog.status')}
            value={status}
            options={['all', ...ADMIN_RUN_STATUSES] as const}
            optionLabel={(option) => runStatusLabel(option, locale)}
            onChange={setStatus}
          />
        )}
        <input
          type="search"
          className="search-box min-w-0 flex-1 basis-48"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder={
            (activeTab === 'events' ? t('adminLog.filterLogs') : t('adminLog.filterRuns')) + '…'
          }
          aria-label={activeTab === 'events' ? t('adminLog.filterLogs') : t('adminLog.filterRuns')}
          autoComplete="off"
        />
      </div>

      {error ? (
        <div className="error-msg flex items-center justify-between gap-3" role="alert">
          <span>{error}</span>
          <button type="button" className="btn btn-secondary" onClick={() => void load()}>
            {t('common.retry')}
          </button>
        </div>
      ) : null}

      {loading && rows === 0 && !error ? (
        <PageSkeleton label={t('common.loading')}>
          <div className="space-y-2 py-2">
            <Bones count={8} className="h-10 w-full" />
          </div>
        </PageSkeleton>
      ) : null}
      {!loading && rows === 0 && !error ? (
        <p className="text-muted py-4 text-sm">
          {activeTab === 'events' ? t('adminLog.emptyEvents') : t('adminLog.emptyRuns')}
        </p>
      ) : null}

      {rows > 0 ? (
        <ul className="divide-y divide-[var(--color-glass-divider)]">
          {activeTab === 'events'
            ? visibleEvents.map((event) => <EventRow key={event.id} event={event} now={now} />)
            : visibleRuns.map((run) => <RunRow key={run.id} endpoint={base} run={run} now={now} />)}
        </ul>
      ) : null}

      {cursor ? (
        <div className="flex justify-center">
          <button
            type="button"
            className="btn btn-secondary"
            disabled={loading}
            onClick={() => void load(cursor)}
          >
            {loading ? t('common.loading') : t('adminLog.loadMore')}
          </button>
        </div>
      ) : null}
    </section>
  );
}
