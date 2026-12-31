import { apiFetch, SelectDropdown, useAuth } from '@dark-avian-labs/ui';
import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';

import { describeError, responseError } from '../../i18n/apiErrors';
import { formatDateTime, formatMs, formatTime } from '../../i18n/format';
import { runLink } from '../home/Timeline';
import { SentinelTabs } from '../shell/SentinelTabs';
import { ForgejoSkeleton } from '../shell/skeletons';
import { ActionsChart, type ChartPoint } from './ActionsChart';

type RangeId = '1h' | '6h' | '24h' | '7d' | '30d' | 'today';

type RunRow = {
  owner: string;
  repo: string;
  runId: number;
  workflowId: string;
  title: string;
  status: string;
  event: string;
  ref: string | null;
  commitSha: string | null;
  runNumber: number;
  htmlUrl: string;
  startedAt: number | null;
  stoppedAt: number | null;
  durationMs: number | null;
};

type Summary = {
  runCount: number;
  successCount: number;
  failureCount: number;
  failurePercent: number | null;
  medianDurationMs: number | null;
  p95DurationMs: number | null;
  repos: Array<{
    owner: string;
    repo: string;
    failedCount: number;
    lastFailureAt: number | null;
    lastCommitSha: string | null;
    lastHtmlUrl: string | null;
  }>;
};

type SyncStatus = {
  configured: boolean;
  bootstrapped: boolean;
  lastPollAt: number | null;
  lastPollError: string | null;
  repos: Array<{
    owner: string;
    repo: string;
    lastOkAt: number | null;
    lastError: string | null;
    lastErrorAt: number | null;
  }>;
};

const RANGES: RangeId[] = ['1h', '6h', '24h', '7d', '30d', 'today'];

const STATUSES = [
  'any',
  'failure',
  'success',
  'running',
  'waiting',
  'cancelled',
  'skipped',
  'blocked',
] as const;

function formatDuration(ms: number | null, startedAt: number | null, status: string): string {
  if (ms != null && Number.isFinite(ms)) {
    return formatMs(ms);
  }
  if ((status === 'running' || status === 'waiting') && startedAt != null) {
    return formatMs(Date.now() - startedAt);
  }
  return '-';
}

function shortSha(sha: string | null): string {
  if (!sha) return '-';
  return sha.slice(0, 7);
}

function statusClass(status: string): string {
  if (status === 'success') return 'text-[var(--color-success)]';
  if (status === 'failure') return 'text-danger';
  if (status === 'running' || status === 'waiting') return 'text-[var(--color-warning)]';
  return 'text-muted';
}

function MetricCard({ label, value, hint }: { label: string; value: string; hint: string }) {
  return (
    <div>
      <p className="text-muted text-sm">{label}</p>
      <p className="summary-readout__value">{value}</p>
      <p className="text-muted mt-1 text-xs">{hint}</p>
    </div>
  );
}

function successRateLabel(summary: Summary | null): string {
  if (!summary) return '-';
  const decided = summary.successCount + summary.failureCount;
  if (decided === 0) return '-';
  return `${((summary.successCount / decided) * 100).toFixed(1)}%`;
}

export function ForgejoPage() {
  const { auth } = useAuth();
  const { t } = useTranslation();
  const statusLabel = (value: string) => t(`forgejo.statuses.${value}`, { defaultValue: value });
  const [workflow, setWorkflow] = useState('');
  const [status, setStatus] = useState<(typeof STATUSES)[number]>('any');
  const [repo, setRepo] = useState('');
  const [range, setRange] = useState<RangeId>('24h');
  const [runs, setRuns] = useState<RunRow[] | null>(null);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [series, setSeries] = useState<ChartPoint[]>([]);
  const [sync, setSync] = useState<SyncStatus | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [updatedAt, setUpdatedAt] = useState<number | null>(null);
  const [filters, setFilters] = useState({ workflow: '', repo: '' });

  useEffect(() => {
    const timer = window.setTimeout(
      () => setFilters({ workflow: workflow.trim(), repo: repo.trim() }),
      300,
    );
    return () => window.clearTimeout(timer);
  }, [workflow, repo]);

  const query = useMemo(() => {
    const params = new URLSearchParams({ range });
    if (filters.workflow) params.set('workflow', filters.workflow);
    if (status !== 'any') params.set('status', status);
    if (filters.repo) params.set('repo', filters.repo);
    return params.toString();
  }, [filters, status, range]);

  useEffect(() => {
    if (auth.status !== 'authenticated') return undefined;
    let cancelled = false;

    async function load(withSync: boolean): Promise<void> {
      try {
        const [runsRes, summaryRes, seriesRes, syncRes] = await Promise.all([
          apiFetch(`/api/actions/runs?${query}`),
          apiFetch(`/api/actions/summary?${query}`),
          apiFetch(`/api/actions/series?${query}`),
          withSync ? apiFetch('/api/actions/sync') : null,
        ]);
        if (cancelled) return;
        const responses = [runsRes, summaryRes, seriesRes, syncRes].filter((res) => res != null);
        const failed =
          responses.find((res) => res.status === 401) ??
          responses.find((res) => res.status === 403) ??
          responses.find((res) => !res.ok);
        if (failed) {
          const failure = await responseError(failed);
          if (failed.status === 401 || failed.status === 403) {
            setError(failure);
            setRuns([]);
            return;
          }
          throw failure;
        }
        const runsBody = (await runsRes.json()) as { runs: RunRow[] };
        const summaryBody = (await summaryRes.json()) as { summary: Summary };
        const seriesBody = (await seriesRes.json()) as { points: ChartPoint[] };
        const syncBody = syncRes ? ((await syncRes.json()) as SyncStatus) : null;
        if (cancelled) return;
        setError(null);
        setRuns(runsBody.runs);
        setSummary(summaryBody.summary);
        setSeries(seriesBody.points);
        if (syncBody) setSync(syncBody);
        setUpdatedAt(Date.now());
      } catch (err: unknown) {
        if (!cancelled) setError(err);
      }
    }

    // Filter changes skip /sync; it only changes when the server poller runs.
    void load(sync === null);
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') void load(true);
    }, 15_000);
    const onWake = (): void => {
      if (document.visibilityState === 'visible') void load(true);
    };
    window.addEventListener('focus', onWake);
    document.addEventListener('visibilitychange', onWake);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
      window.removeEventListener('focus', onWake);
      document.removeEventListener('visibilitychange', onWake);
    };
  }, [auth.status, query]);

  const syncErrors = sync?.repos.filter((row) => row.lastError) ?? [];
  const errorText = error ? describeError(error, 'forgejo.loadFailed') : null;
  const statusOptions = STATUSES.map((value) => ({
    value,
    label: value === 'any' ? t('forgejo.filters.anyStatus') : statusLabel(value),
  }));

  return (
    <div className="space-y-4">
      <SentinelTabs
        active="forgejo"
        trailing={
          <>
            {updatedAt ? (
              <span className="text-muted mr-3 ml-4 text-xs">
                {t('common.updated', { time: formatTime(updatedAt) })}
              </span>
            ) : null}
          </>
        }
      />

      <div className="glass-surface flex flex-wrap items-end gap-3 p-3">
        <label className="flex min-w-[12rem] flex-1 flex-col gap-1 text-sm">
          <span className="text-muted">{t('forgejo.filters.workflow')}</span>
          <input
            className="search-box w-full"
            value={workflow}
            onChange={(event) => setWorkflow(event.target.value)}
            placeholder={t('forgejo.filters.workflowPlaceholder')}
          />
        </label>
        <div className="flex min-w-[9rem] flex-col gap-1 text-sm">
          <label htmlFor="forgejo-status" className="text-muted">
            {t('forgejo.filters.status')}
          </label>
          <SelectDropdown
            id="forgejo-status"
            value={status}
            options={statusOptions}
            preserveOrder
            buttonAriaLabel={t('forgejo.filters.status')}
            onChange={(value) => setStatus(value as (typeof STATUSES)[number])}
            triggerClassName="user-menu-select-trigger select-dropdown-trigger flex h-10 w-full cursor-pointer items-center justify-between text-left text-sm"
          />
        </div>
        <label className="flex min-w-[10rem] flex-1 flex-col gap-1 text-sm">
          <span className="text-muted">{t('forgejo.filters.repo')}</span>
          <input
            className="search-box w-full"
            value={repo}
            onChange={(event) => setRepo(event.target.value)}
            placeholder={t('forgejo.filters.repoPlaceholder')}
          />
        </label>
        <div className="flex flex-wrap gap-1" role="tablist" aria-label={t('common.timeRange')}>
          {RANGES.map((item) => (
            <button
              key={item}
              type="button"
              className={range === item ? 'tab active' : 'tab'}
              role="tab"
              aria-selected={range === item}
              onClick={() => setRange(item)}
            >
              {t(`ranges.${item}`)}
            </button>
          ))}
        </div>
      </div>

      {errorText ? (
        <div className="error-msg" role="alert">
          {errorText}
        </div>
      ) : null}

      {error || runs !== null ? (
        <>
          <div className="summary-readout glass-shell monitor-panel">
            <MetricCard
              label={t('forgejo.cards.runs')}
              value={summary ? String(summary.runCount) : '-'}
              hint={
                summary
                  ? t('forgejo.cards.runsHint', {
                      ok: summary.successCount,
                      failed: summary.failureCount,
                    })
                  : t('forgejo.cards.matching')
              }
            />
            <MetricCard
              label={t('forgejo.cards.successRate')}
              value={successRateLabel(summary)}
              hint={
                summary && summary.successCount + summary.failureCount > 0
                  ? t('forgejo.cards.failureHint', {
                      percent: summary.failurePercent?.toFixed(1) ?? '0',
                    })
                  : t('forgejo.cards.finishedOnly')
              }
            />
            <MetricCard
              label={t('forgejo.cards.median')}
              value={summary?.medianDurationMs == null ? '-' : formatMs(summary.medianDurationMs)}
              hint={t('forgejo.cards.finishedInRange')}
            />
            <MetricCard
              label={t('forgejo.cards.p95')}
              value={summary?.p95DurationMs == null ? '-' : formatMs(summary.p95DurationMs)}
              hint={t('forgejo.cards.finishedInRange')}
            />
          </div>

          <ActionsChart points={series} />
        </>
      ) : (
        <ForgejoSkeleton chrome={false} label={t('forgejo.loadingRuns')} />
      )}

      {sync && !sync.configured ? (
        <p className="text-muted text-sm">{t('forgejo.notConfigured')}</p>
      ) : null}

      {sync?.lastPollError ? (
        <div className="error-msg" role="alert">
          {t('forgejo.lastPollError', { error: sync.lastPollError })}
        </div>
      ) : null}

      {syncErrors.length > 0 ? (
        <p className="text-muted text-sm">
          {t('forgejo.syncFailed', {
            count: syncErrors.length,
            example: syncErrors[0]
              ? t('forgejo.syncExample', { repo: `${syncErrors[0].owner}/${syncErrors[0].repo}` })
              : '',
          })}
        </p>
      ) : null}

      {status === 'any' && summary && summary.failureCount > 0 && (
        <div className="glass-shell monitor-tools p-3">
          <button className="tab text-danger" onClick={() => setStatus('failure')}>
            {t('monitor.failures')} · {summary.failureCount}
          </button>
          {runs
            ?.filter((r) => r.status === 'failure' && r.startedAt && r.startedAt > 0)
            .slice(0, 3)
            .map((r) => (
              <Link
                className="tab"
                key={r.owner + r.repo + r.runId}
                to={runLink(r, r.startedAt!, r.stoppedAt)}
              >
                {r.repo} · {r.workflowId} #{r.runNumber}
              </Link>
            ))}
        </div>
      )}
      {summary && filters.workflow && summary.repos.length > 0 ? (
        <div className="table-container glass-surface">
          <div className="table-scroll">
            <table className="fleet-table">
              <thead>
                <tr>
                  <th scope="col">{t('forgejo.columns.repo')}</th>
                  <th scope="col">{t('forgejo.columns.failed')}</th>
                  <th scope="col">{t('forgejo.columns.lastFailure')}</th>
                  <th scope="col">{t('forgejo.columns.sha')}</th>
                </tr>
              </thead>
              <tbody>
                {summary.repos.map((row) => (
                  <tr key={`${row.owner}/${row.repo}`}>
                    <td className="text-foreground font-medium">
                      {row.lastHtmlUrl ? (
                        <a
                          href={row.lastHtmlUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="text-foreground underline-offset-2 hover:underline"
                        >
                          {row.owner}/{row.repo}
                        </a>
                      ) : (
                        `${row.owner}/${row.repo}`
                      )}
                    </td>
                    <td>{row.failedCount}</td>
                    <td>{row.lastFailureAt == null ? '-' : formatDateTime(row.lastFailureAt)}</td>
                    <td>
                      <code>{shortSha(row.lastCommitSha)}</code>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : null}

      {!error && runs ? (
        <div className="table-container glass-surface">
          <div className="table-scroll">
            <table className="fleet-table" style={{ minWidth: '64rem' }}>
              <thead>
                <tr>
                  <th scope="col">{t('forgejo.columns.when')}</th>
                  <th scope="col">{t('forgejo.columns.repo')}</th>
                  <th scope="col">{t('forgejo.columns.workflow')}</th>
                  <th scope="col">{t('forgejo.columns.status')}</th>
                  <th scope="col">{t('forgejo.columns.event')}</th>
                  <th scope="col">{t('forgejo.columns.ref')}</th>
                  <th scope="col">{t('forgejo.columns.sha')}</th>
                  <th scope="col">{t('forgejo.columns.duration')}</th>
                </tr>
              </thead>
              <tbody>
                {runs.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="text-muted py-8 text-center text-sm">
                      {t('forgejo.noRuns')}
                    </td>
                  </tr>
                ) : null}
                {runs.map((run) => (
                  <tr key={`${run.owner}/${run.repo}/${run.runId}`}>
                    <td>{run.startedAt == null ? '-' : formatDateTime(run.startedAt)}</td>
                    <td className="text-foreground font-medium">
                      <a
                        href={run.htmlUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="text-foreground underline-offset-2 hover:underline"
                      >
                        {run.owner}/{run.repo}
                      </a>
                    </td>
                    <td title={run.title}>
                      {run.startedAt && run.startedAt > 0 ? (
                        <Link
                          className="text-accent block truncate"
                          to={runLink(run, run.startedAt, run.stoppedAt)}
                        >
                          {run.workflowId} #{run.runNumber} ↗
                        </Link>
                      ) : (
                        run.workflowId
                      )}
                    </td>
                    <td className={statusClass(run.status)}>
                      {run.status === 'running' && <span className="running-light" aria-hidden />}
                      {statusLabel(run.status)}
                    </td>
                    <td>{run.event || '-'}</td>
                    <td className="truncate">{run.ref || '-'}</td>
                    <td>
                      <code>{shortSha(run.commitSha)}</code>
                    </td>
                    <td>{formatDuration(run.durationMs, run.startedAt, run.status)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : null}
    </div>
  );
}
