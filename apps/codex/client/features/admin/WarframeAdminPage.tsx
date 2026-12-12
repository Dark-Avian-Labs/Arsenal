import { MaterialSymbol, Modal } from '@dark-avian-labs/ui';
import { apiFetch, i18n, useAuth, useLocale } from '@dark-avian-labs/ui';
import type { TFunction } from 'i18next';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { isHelminthNonSubsumableItemName } from '../../../server/games/warframe/helminthExceptions';
import type {
  WarframeColumn as Column,
  WarframeRow as Row,
  WarframeSyncResult as SyncResult,
  WarframeWorksheet as Worksheet,
  WarframeWorksheetData as WorksheetData,
  WarframeWorksheetSyncResult as WorksheetSyncResult,
} from '../../../shared/warframeTypes.js';
import { useLayoutSlots } from '../../components/Layout/useLayoutSlots';
import { useTableScrollStyle } from '../../hooks/useTableScrollStyle';
import {
  TAB_ORDER as WORKSHEET_ORDER,
  warframeColumnLabel,
  warframeStatusLabel,
  worksheetLabel,
} from '../warframe/warframeConstants.js';
import {
  warframeDisplayName,
  warframeItemName,
  warframeRowMatchesSearch,
} from '../warframe/warframeNames.js';
import { WarframeSyncAdminTool } from './WarframeSyncAdminTool';

const NAME_PREVIEW_LIMIT = 10;

function formatNameSample(
  names: string[],
  t: TFunction,
  limit = NAME_PREVIEW_LIMIT,
): string | null {
  if (names.length === 0) return null;
  const slice = names.slice(0, limit);
  const suffix =
    names.length > limit
      ? ` ${t('warframeAdmin.report.more', { count: names.length - limit })}`
      : '';
  return `${slice.join(', ')}${suffix}`;
}

function worksheetHasActivity(sheet: WorksheetSyncResult): boolean {
  return (
    sheet.added.length > 0 ||
    sheet.deleted.length > 0 ||
    sheet.markedUnavailable.length > 0 ||
    sheet.mismatched.length > 0
  );
}

const worksheetOrderIndex = new Map<string, number>(
  WORKSHEET_ORDER.map((name, index) => [name, index]),
);

function SyncFromArmoryReportModal({
  open,
  result,
  onClose,
}: {
  open: boolean;
  result: SyncResult | null;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  return (
    <Modal
      open={open}
      onClose={onClose}
      ariaLabelledBy="warframe-sync-report-title"
      className="glass-modal-surface warframe-sync-report-modal"
    >
      {!result ? (
        <>
          <h2 id="warframe-sync-report-title">{t('warframeAdmin.report.title')}</h2>
          <p className="text-muted text-sm">{t('warframeAdmin.report.noData')}</p>
          <div className="modal-actions">
            <button type="button" className="btn btn-cancel" onClick={onClose}>
              {t('common.close')}
            </button>
          </div>
        </>
      ) : (
        <SyncFromArmoryReportBody result={result} onClose={onClose} />
      )}
    </Modal>
  );
}

function SyncFromArmoryReportBody({
  result,
  onClose,
}: {
  result: SyncResult;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const { summary, cleanup, users } = result;
  const marketLinkSync = result.marketLinkSync ?? { ran: false as const };
  const totalMovement =
    summary.added + summary.deleted + summary.markedUnavailable + summary.mismatched;
  const cleanupRemoved = cleanup?.deleted ?? 0;
  const cleanupReview = cleanup?.requiresConfirmation ?? 0;
  const marketHadSuccessfulRefresh =
    marketLinkSync.ran && (marketLinkSync.rowsProcessed > 0 || marketLinkSync.rowsWithLink > 0);
  const marketHadNoActivity =
    !marketLinkSync.ran ||
    (marketLinkSync.rowsProcessed === 0 &&
      marketLinkSync.rowsWithLink === 0 &&
      marketLinkSync.failedWorksheets.length === 0);

  return (
    <>
      <h2 id="warframe-sync-report-title">{t('warframeAdmin.report.complete')}</h2>
      <p className="text-muted mt-2 text-sm leading-relaxed">{t('warframeAdmin.report.intro')}</p>

      <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
        <dt className="text-muted">{t('warframeAdmin.report.newRows')}</dt>
        <dd className="font-mono font-medium tabular-nums">{summary.added}</dd>
        <dt className="text-muted">{t('warframeAdmin.report.removedRows')}</dt>
        <dd className="font-mono font-medium tabular-nums">{summary.deleted}</dd>
        <dt className="text-muted">{t('warframeAdmin.report.markedUnavailable')}</dt>
        <dd className="font-mono font-medium tabular-nums">{summary.markedUnavailable}</dd>
        <dt className="text-muted">{t('warframeAdmin.report.mismatched')}</dt>
        <dd className="font-mono font-medium tabular-nums">{summary.mismatched}</dd>
        <dt className="text-muted">{t('warframeAdmin.report.marketLinks')}</dt>
        <dd className="text-sm leading-snug">
          {!marketLinkSync.ran ? (
            <span className="text-muted">{t('warframeAdmin.report.notRun')}</span>
          ) : marketLinkSync.failedWorksheets.length > 0 &&
            marketLinkSync.rowsProcessed === 0 &&
            marketLinkSync.rowsWithLink === 0 ? (
            <span className="text-warning">{t('warframeAdmin.report.importFailed')}</span>
          ) : (
            <>
              <span className="text-muted">
                {t('warframeAdmin.report.rowsWithUrl', {
                  count: marketLinkSync.rowsWithLink,
                  updated: marketLinkSync.rowsProcessed,
                })}
              </span>
              {marketLinkSync.failedWorksheets.length > 0 ? (
                <span className="text-warning mt-1 block">
                  {t('warframeAdmin.report.worksheetsFailed', {
                    count: marketLinkSync.failedWorksheets.length,
                    users: marketLinkSync.failedWorksheets
                      .map((f) => `${f.clerkUserId} · ${f.worksheet}`)
                      .join('; '),
                  })}
                </span>
              ) : null}
            </>
          )}
        </dd>
      </dl>

      {cleanupRemoved > 0 || cleanupReview > 0 ? (
        <div
          className={`rounded-ui mt-4 border px-3 py-2 text-sm ${
            cleanupReview > 0
              ? 'border-warning/40 bg-warning/10'
              : 'border-[var(--color-glass-border)] bg-[var(--color-glass)]'
          }`}
        >
          <p className="font-medium">{t('warframeAdmin.report.duplicateCleanup')}</p>
          <ul className="text-muted mt-1 list-inside list-disc space-y-0.5">
            {cleanupRemoved > 0 ? (
              <li>{t('warframeAdmin.report.removedDuplicates', { count: cleanupRemoved })}</li>
            ) : null}
            {cleanupReview > 0 ? (
              <li>{t('warframeAdmin.report.reviewDuplicates', { count: cleanupReview })}</li>
            ) : null}
          </ul>
        </div>
      ) : null}

      {totalMovement === 0 && cleanupRemoved === 0 && cleanupReview === 0 && marketHadNoActivity ? (
        <p className="text-muted mt-4 text-sm">{t('warframeAdmin.report.noChanges')}</p>
      ) : totalMovement === 0 &&
        cleanupRemoved === 0 &&
        cleanupReview === 0 &&
        marketHadSuccessfulRefresh ? (
        <p className="text-muted mt-4 text-sm">
          {t('warframeAdmin.report.onlyMarket', {
            withUrl: marketLinkSync.rowsWithLink,
            updated: marketLinkSync.rowsProcessed,
          })}
        </p>
      ) : (
        <div className="mt-4 max-h-[min(50vh,22rem)] space-y-4 overflow-y-auto border-t border-[var(--color-glass-border)] pt-4">
          {users.map((u) => {
            const activeSheets = u.worksheets.filter(worksheetHasActivity);
            if (activeSheets.length === 0) return null;
            return (
              <div key={u.clerkUserId}>
                {users.length > 1 ? (
                  <p className="text-muted mb-2 text-xs font-semibold tracking-wide uppercase">
                    {t('warframeAdmin.report.user', { id: u.clerkUserId })}
                  </p>
                ) : null}
                {activeSheets.map((ws) => {
                  const label = worksheetLabel(ws.worksheet, t);
                  const addedLine = formatNameSample(ws.added, t);
                  const deletedLine = formatNameSample(ws.deleted, t);
                  const unavailableLine = formatNameSample(ws.markedUnavailable, t);
                  return (
                    <div key={`${u.clerkUserId}-${ws.worksheet}`} className="mb-4 last:mb-0">
                      <h3 className="text-sm font-semibold">{label}</h3>
                      <ul className="text-muted mt-1.5 list-inside list-disc space-y-1 text-sm leading-relaxed">
                        {ws.added.length > 0 ? (
                          <li>
                            <span className="text-[var(--color-foreground)]">
                              {t('warframeAdmin.report.added', { count: ws.added.length })}
                            </span>{' '}
                            {addedLine}
                          </li>
                        ) : null}
                        {ws.deleted.length > 0 ? (
                          <li>
                            <span className="text-[var(--color-foreground)]">
                              {t('warframeAdmin.report.removed', { count: ws.deleted.length })}
                            </span>{' '}
                            {deletedLine}
                          </li>
                        ) : null}
                        {ws.markedUnavailable.length > 0 ? (
                          <li>
                            <span className="text-[var(--color-foreground)]">
                              {t('warframeAdmin.report.unavailable', {
                                count: ws.markedUnavailable.length,
                              })}
                            </span>{' '}
                            {unavailableLine}
                          </li>
                        ) : null}
                        {ws.mismatched.length > 0 ? (
                          <li>
                            <span className="text-[var(--color-foreground)]">
                              {t('warframeAdmin.report.notInCatalog', {
                                count: ws.mismatched.length,
                              })}
                            </span>{' '}
                            {t('warframeAdmin.report.notInCatalogNote')}
                          </li>
                        ) : null}
                      </ul>
                    </div>
                  );
                })}
              </div>
            );
          })}
        </div>
      )}

      <div className="modal-actions">
        <button type="button" className="btn btn-cancel" onClick={onClose}>
          {t('common.close')}
        </button>
      </div>
    </>
  );
}

function statusClass(value: string, columnName: string, rowDisplayName?: string): string {
  if (columnName === 'Helminth') {
    if (value === 'Yes') return 'status-btn helminth-btn yes';
    if (
      value === 'Unavailable' ||
      (rowDisplayName !== undefined && isHelminthNonSubsumableItemName(rowDisplayName))
    ) {
      return 'status-btn helminth-btn unavailable';
    }
    return 'status-btn helminth-btn empty';
  }
  return `status-btn ${value.toLowerCase() || 'empty'}`;
}

function cellDisplay(
  value: string | undefined,
  columnName: string,
  t: TFunction,
  rowDisplayName?: string,
): string {
  if (columnName === 'Helminth') {
    if (value === 'Yes') return '\u2713';
    if (
      value === 'Unavailable' ||
      (rowDisplayName && isHelminthNonSubsumableItemName(rowDisplayName))
    ) {
      return 'X';
    }
    return '\u2014';
  }
  return warframeStatusLabel(value ?? '', t) || '—';
}

export function WarframeAdminPage() {
  const { t } = useTranslation();
  const locale = useLocale();
  const { auth } = useAuth();
  const { setHeaderCenter } = useLayoutSlots();
  const isAdmin = auth.status === 'authenticated' && auth.isAdmin;
  const [worksheets, setWorksheets] = useState<Worksheet[]>([]);
  const [worksheetId, setWorksheetId] = useState<number | null>(null);
  const [data, setData] = useState<WorksheetData>({ columns: [], rows: [] });
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [loadingData, setLoadingData] = useState(false);
  const [syncReportOpen, setSyncReportOpen] = useState(false);
  const [lastSyncReport, setLastSyncReport] = useState<SyncResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [summary, setSummary] = useState<SyncResult['summary'] | null>(null);
  const [cleanup, setCleanup] = useState<SyncResult['cleanup'] | null>(null);
  const [mismatchedByWorksheet, setMismatchedByWorksheet] = useState<Record<string, Set<number>>>(
    {},
  );
  const mountedRef = useRef(true);
  const worksheetIdRef = useRef<number | null>(null);
  const dataLoadGenerationRef = useRef(0);
  const { tableScrollRef, tableScrollStyle } = useTableScrollStyle(430, worksheetId ?? 0);

  useEffect(() => {
    worksheetIdRef.current = worksheetId;
  }, [worksheetId]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const loadWorksheets = useCallback(async (): Promise<void> => {
    setLoading(true);
    setError(null);
    try {
      const response = await apiFetch('/api/warframe/worksheets');
      if (!response.ok) throw new Error(i18n.t('warframeAdmin.errors.loadWorksheets'));
      const body = (await response.json()) as { worksheets?: Worksheet[] };
      const next = Array.isArray(body.worksheets) ? body.worksheets : [];
      const sorted = [...next].sort((a, b) => {
        const ai = worksheetOrderIndex.get(a.name) ?? Number.MAX_SAFE_INTEGER;
        const bi = worksheetOrderIndex.get(b.name) ?? Number.MAX_SAFE_INTEGER;
        if (ai !== bi) return ai - bi;
        return a.name.localeCompare(b.name);
      });
      setWorksheets(sorted);
      setWorksheetId((current) => current ?? sorted[0]?.id ?? null);
    } catch (err) {
      setError(err instanceof Error ? err.message : i18n.t('warframeAdmin.errors.loadWorksheets'));
    } finally {
      setLoading(false);
    }
  }, []);

  const loadWorksheetData = useCallback(async (targetWorksheetId: number) => {
    const generation = ++dataLoadGenerationRef.current;
    const isStale = (): boolean =>
      !mountedRef.current ||
      dataLoadGenerationRef.current !== generation ||
      worksheetIdRef.current !== targetWorksheetId;
    setLoadingData(true);
    try {
      const response = await apiFetch(`/api/warframe/worksheets/${targetWorksheetId}`);
      if (!response.ok) throw new Error(i18n.t('warframeAdmin.errors.loadWorksheetData'));
      const body = (await response.json()) as {
        columns?: Column[];
        rows?: Row[];
      };
      if (isStale()) return;
      setData({
        columns: Array.isArray(body.columns) ? body.columns : [],
        rows: Array.isArray(body.rows) ? body.rows : [],
      });
    } catch (err) {
      if (isStale()) return;
      console.error('[warframe admin] Failed to load worksheet data', err);
      setError(
        err instanceof Error ? err.message : i18n.t('warframeAdmin.errors.loadWorksheetData'),
      );
    } finally {
      if (!isStale()) {
        setLoadingData(false);
      }
    }
  }, []);

  const loadPreview = useCallback(async (): Promise<void> => {
    try {
      const response = await apiFetch('/api/warframe/admin/sync-preview', {
        method: 'POST',
      });
      if (!response.ok) throw new Error(i18n.t('warframeAdmin.errors.loadPreview'));
      const body = (await response.json()) as SyncResult;
      setSummary(body.summary ?? null);
      setCleanup(body.cleanup ?? null);
      const firstUser = body.users?.[0];
      const mismatchMap: Record<string, Set<number>> = {};
      if (firstUser?.worksheets) {
        for (const sheet of firstUser.worksheets) {
          mismatchMap[sheet.worksheet] = new Set(sheet.mismatched ?? []);
        }
      }
      setMismatchedByWorksheet(mismatchMap);
    } catch (err) {
      setError(err instanceof Error ? err.message : i18n.t('warframeAdmin.errors.loadPreview'));
    }
  }, []);

  useEffect(() => {
    void loadWorksheets();
    void loadPreview();
  }, [loadPreview, loadWorksheets]);

  useEffect(() => {
    if (worksheetId === null) return;
    void loadWorksheetData(worksheetId).catch((err) => {
      setError(
        err instanceof Error ? err.message : i18n.t('warframeAdmin.errors.loadWorksheetData'),
      );
    });
  }, [loadWorksheetData, worksheetId]);

  const activeWorksheetName = useMemo(
    () => worksheets.find((worksheet) => worksheet.id === worksheetId)?.name ?? '',
    [worksheetId, worksheets],
  );

  const mismatchedRows = mismatchedByWorksheet[activeWorksheetName] ?? new Set<number>();

  const filteredRows = useMemo(
    () => data.rows.filter((row) => warframeRowMatchesSearch(row, search)),
    [data.rows, search],
  );

  const closeSyncReport = useCallback(() => {
    setSyncReportOpen(false);
    setLastSyncReport(null);
  }, []);

  const handleSyncComplete = useCallback(async (): Promise<void> => {
    await loadWorksheets();
    const currentWorksheetId = worksheetIdRef.current;
    if (currentWorksheetId !== null) {
      await loadWorksheetData(currentWorksheetId);
    }
    await loadPreview();
  }, [loadPreview, loadWorksheetData, loadWorksheets]);

  useEffect(() => {
    setHeaderCenter(
      <div className="search-wrapper">
        <input
          id="codex-warframe-admin-search"
          name="search"
          type="text"
          role="searchbox"
          enterKeyHint="search"
          autoComplete="off"
          className="search-box"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          aria-label={t('warframeAdmin.searchAria')}
          placeholder={t('search.placeholder')}
        />
        <button
          type="button"
          className={`search-clear ${search.length > 0 ? 'visible' : ''}`}
          aria-label={t('search.clear')}
          onClick={() => setSearch('')}
        >
          <MaterialSymbol name="close" style={{ fontSize: 18 }} />
        </button>
      </div>,
    );
    return () => {
      setHeaderCenter(null);
    };
  }, [search, setHeaderCenter, t]);

  if (!isAdmin) {
    return (
      <section className="glass-shell p-6">
        <h1 className="mb-2 text-2xl font-semibold">{t('warframeAdmin.title')}</h1>
        <p className="text-muted text-sm">{t('admin.accessRequired')}</p>
      </section>
    );
  }

  if (loading) {
    return (
      <div className="loading" role="status" aria-live="polite">
        {t('warframeAdmin.loading')}
      </div>
    );
  }

  return (
    <section className="space-y-4">
      <SyncFromArmoryReportModal
        open={syncReportOpen}
        result={lastSyncReport}
        onClose={closeSyncReport}
      />
      <header>
        <h1 className="text-2xl font-semibold">{t('warframeAdmin.title')}</h1>
        <p className="text-muted mt-1 text-sm">{t('warframeAdmin.intro')}</p>
      </header>
      <WarframeSyncAdminTool
        onSyncComplete={async (result) => {
          setLastSyncReport(result);
          setSyncReportOpen(true);
          await handleSyncComplete();
        }}
      />
      {error ? (
        <p className="text-danger text-sm" role="alert">
          {error}
        </p>
      ) : null}
      {summary ? (
        <div className="sync-summary" aria-label={t('warframeAdmin.pendingAria')}>
          <span className="text-muted">{t('warframeAdmin.pending.title')}</span>
          <span>{t('warframeAdmin.pending.added', { count: summary.added })}</span>
          <span>{t('warframeAdmin.pending.deleted', { count: summary.deleted })}</span>
          <span>
            {t('warframeAdmin.pending.unavailable', { count: summary.markedUnavailable })}
          </span>
          <span>{t('warframeAdmin.pending.mismatched', { count: summary.mismatched })}</span>
          {cleanup ? (
            <span>{t('warframeAdmin.pending.cleanupDeleted', { count: cleanup.deleted })}</span>
          ) : null}
          {cleanup && cleanup.requiresConfirmation > 0 ? (
            <span>
              {t('warframeAdmin.pending.cleanupReview', { count: cleanup.requiresConfirmation })}
            </span>
          ) : null}
          <span className="text-muted">{t('warframeAdmin.pending.marketNote')}</span>
        </div>
      ) : null}
      {cleanup && cleanup.requiresConfirmationRows.length > 0 ? (
        <p className="text-warning text-sm" role="status">
          {t('warframeAdmin.cleanupWarning')}
        </p>
      ) : null}

      <div className="tabs" role="tablist" aria-label={t('warframeAdmin.categoriesAria')}>
        {worksheets.map((worksheet) => (
          <button
            key={worksheet.id}
            type="button"
            className={`tab ${worksheetId === worksheet.id ? 'active' : ''}`}
            role="tab"
            aria-selected={worksheetId === worksheet.id}
            onClick={() => setWorksheetId(worksheet.id)}
          >
            {worksheetLabel(worksheet.name, t)}
          </button>
        ))}
      </div>

      <div className="table-container" aria-busy={loadingData}>
        {loadingData ? (
          <div
            className="absolute inset-0 z-20 flex items-center justify-center bg-black/40 backdrop-blur-[1px]"
            role="status"
            aria-live="polite"
          >
            <span className="loading p-0">{t('warframeAdmin.loadingData')}</span>
          </div>
        ) : null}
        <div
          ref={tableScrollRef}
          className={`table-scroll ${loadingData ? 'opacity-60' : ''}`}
          style={tableScrollStyle}
        >
          <table style={{ tableLayout: 'fixed' }}>
            <colgroup>
              <col style={{ width: 'auto' }} />
              {data.columns.map((column) => (
                <col
                  key={`col-${column.id}`}
                  style={{
                    width: column.name === 'Helminth' ? '150px' : '200px',
                  }}
                />
              ))}
            </colgroup>
            <thead>
              <tr>
                <th>{t('warframe.table.name')}</th>
                {data.columns.map((column) => (
                  <th key={column.id} className="text-center">
                    {warframeColumnLabel(column.name, t)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {loadingData ? (
                <tr>
                  <td
                    className="text-muted text-center"
                    colSpan={Math.max(data.columns.length + 1, 1)}
                  >
                    {t('warframeAdmin.loadingData')}
                  </td>
                </tr>
              ) : (
                filteredRows.map((row) => {
                  const englishName = warframeItemName(row);
                  const displayName = warframeDisplayName(row, locale) || t('warframe.unnamed');
                  const isMismatch = mismatchedRows.has(row.id);
                  return (
                    <tr key={row.id} className={isMismatch ? 'sync-mismatch-row' : undefined}>
                      <td className="item-name">{displayName}</td>
                      {data.columns.map((column) => {
                        const value = row.values?.[String(column.id)];
                        return (
                          <td key={`${row.id}-${column.id}`} className="status-cell">
                            <button
                              type="button"
                              className={statusClass(value ?? '', column.name, englishName)}
                              disabled
                              aria-label={t('warframeAdmin.statusFor', {
                                column: warframeColumnLabel(column.name, t),
                                name: displayName,
                              })}
                            >
                              {cellDisplay(value, column.name, t, englishName)}
                            </button>
                          </td>
                        );
                      })}
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}
