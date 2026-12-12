import { AdminLogPanel, apiFetch, Button } from '@dark-avian-labs/ui';
import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

type CatalogStatus = {
  heroes: number;
  artifacts: number;
  missingStats: number;
};

type ImportSummary = CatalogStatus & {
  portraitsCopied: number;
};

export function AdminPage() {
  const { t } = useTranslation();
  const [status, setStatus] = useState<CatalogStatus | null>(null);
  const [lastImport, setLastImport] = useState<ImportSummary | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [running, setRunning] = useState(false);

  const loadStatus = useCallback(async () => {
    const response = await apiFetch('/api/admin/catalog');
    if (!response.ok) throw new Error(t('admin.loadFailed'));
    const body = (await response.json()) as CatalogStatus;
    setStatus(body);
  }, [t]);

  useEffect(() => {
    void loadStatus().catch((err: unknown) => {
      setError(err instanceof Error ? err.message : t('admin.loadFailed'));
    });
  }, [loadStatus, t]);

  async function importCatalog(): Promise<void> {
    setRunning(true);
    setError(null);
    try {
      const response = await apiFetch('/api/admin/import-catalog', {
        method: 'POST',
      });
      const body = (await response.json().catch(() => null)) as
        | (ImportSummary & { error?: string })
        | null;
      if (!response.ok) {
        setError(body?.error ?? t('admin.importFailed'));
        return;
      }
      if (body) {
        setLastImport(body);
        setStatus({
          heroes: body.heroes,
          artifacts: body.artifacts,
          missingStats: body.missingStats,
        });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : t('admin.importFailed'));
    } finally {
      setRunning(false);
    }
  }

  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-6">
      <section className="glass-shell p-6">
        <h1 className="text-2xl font-semibold">{t('admin.title')}</h1>
        <p className="text-muted mt-1 text-sm">{t('admin.description')}</p>
      </section>
      <section className="glass-surface space-y-3 p-4 sm:p-6">
        <h2 className="text-lg font-semibold">{t('admin.catalog')}</h2>
        <dl className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-3">
          <div>
            <dt className="text-muted">{t('admin.heroes')}</dt>
            <dd className="text-lg font-semibold">{status?.heroes ?? '—'}</dd>
          </div>
          <div>
            <dt className="text-muted">{t('admin.artifacts')}</dt>
            <dd className="text-lg font-semibold">{status?.artifacts ?? '—'}</dd>
          </div>
          <div>
            <dt className="text-muted">{t('admin.missingStats')}</dt>
            <dd className="text-lg font-semibold">{status?.missingStats ?? '—'}</dd>
          </div>
        </dl>
        {lastImport ? (
          <p className="text-muted mt-3 text-sm">
            {t('admin.lastSync', { count: lastImport.portraitsCopied })}
          </p>
        ) : null}
        {error ? <p className="text-danger mt-3 text-sm">{error}</p> : null}
        <div className="modal-actions mt-5 justify-start">
          <Button variant="accent" disabled={running} onClick={() => void importCatalog()}>
            {running ? t('admin.syncing') : t('admin.sync')}
          </Button>
        </div>
      </section>
      <AdminLogPanel />
    </div>
  );
}
