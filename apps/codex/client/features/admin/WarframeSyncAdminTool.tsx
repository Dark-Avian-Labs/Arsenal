import { apiFetch, i18n } from '@dark-avian-labs/ui';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import type { WarframeSyncResult as SyncResult } from '../../../shared/warframeTypes.js';

type WarframeSyncAdminToolProps = {
  onSyncComplete?: (result: SyncResult) => void | Promise<void>;
};

type SyncRunStatus = {
  id?: number;
  status?: string;
  summary?: SyncResult | null;
  error?: string | null;
};

async function waitForSyncRun(pollUrl: string, signal: AbortSignal): Promise<SyncResult> {
  const deadline = Date.now() + 30 * 60 * 1000;
  while (Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, 1500));
    const pollRes = await apiFetch(pollUrl, { signal });
    const pollBody = (await pollRes.json().catch(() => null)) as SyncRunStatus | null;
    if (!pollRes.ok || !pollBody) throw new Error(i18n.t('warframeAdmin.sync.errors.poll'));
    if (pollBody.status === 'failed')
      throw new Error(pollBody.error || i18n.t('warframeAdmin.sync.errors.failed'));
    if (pollBody.status === 'succeeded' && pollBody.summary) return pollBody.summary;
  }
  throw new Error(i18n.t('warframeAdmin.sync.errors.timeout'));
}

export function WarframeSyncAdminTool({ onSyncComplete }: WarframeSyncAdminToolProps) {
  const { t } = useTranslation();
  const [runningSync, setRunningSync] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const mountedRef = useRef(true);
  const syncAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      syncAbortRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void (async () => {
      try {
        const response = await apiFetch('/api/warframe/admin/sync/runs/latest', {
          signal: controller.signal,
        });
        if (!response.ok) return;
        const run = (await response.json().catch(() => null)) as SyncRunStatus | null;
        if (typeof run?.id !== 'number' || (run.status !== 'pending' && run.status !== 'running')) {
          return;
        }
        setRunningSync(true);
        const result = await waitForSyncRun(
          `/api/warframe/admin/sync/runs/${run.id}`,
          controller.signal,
        );
        await onSyncComplete?.(result);
      } catch (err) {
        if (controller.signal.aborted) return;
        setError(err instanceof Error ? err.message : i18n.t('warframeAdmin.sync.errors.run'));
      } finally {
        if (!controller.signal.aborted) setRunningSync(false);
      }
    })();
    return () => controller.abort();
  }, []);

  const handleSync = useCallback(async (): Promise<void> => {
    syncAbortRef.current?.abort();
    const controller = new AbortController();
    syncAbortRef.current = controller;
    setRunningSync(true);
    setError(null);
    try {
      const response = await apiFetch('/api/warframe/admin/sync-source', {
        method: 'POST',
        signal: controller.signal,
      });
      const body = (await response.json().catch(() => null)) as
        | SyncResult
        | { error?: string; runId?: number; pollUrl?: string }
        | null;
      if (!response.ok || (body && 'error' in body && body.error)) {
        throw new Error(
          (body && 'error' in body && body.error) || i18n.t('warframeAdmin.sync.errors.run'),
        );
      }

      let result: SyncResult | null = null;
      if (response.status === 202 && body && 'runId' in body && typeof body.runId === 'number') {
        const pollUrl =
          typeof body.pollUrl === 'string'
            ? body.pollUrl
            : `/api/warframe/admin/sync/runs/${body.runId}`;
        result = await waitForSyncRun(pollUrl, controller.signal);
      } else {
        result = body as SyncResult;
      }

      if (controller.signal.aborted || !mountedRef.current) return;
      await onSyncComplete?.(result);
    } catch (err) {
      if (controller.signal.aborted || !mountedRef.current) return;
      setError(err instanceof Error ? err.message : i18n.t('warframeAdmin.sync.errors.run'));
    } finally {
      if (mountedRef.current && !controller.signal.aborted) {
        setRunningSync(false);
      }
    }
  }, [onSyncComplete]);

  return (
    <div className="glass-surface space-y-3 p-4 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">{t('warframeAdmin.sync.title')}</h2>
          <p className="text-muted mt-1 text-sm">{t('warframeAdmin.sync.description')}</p>
        </div>
        <button
          type="button"
          className="btn btn-accent"
          onClick={() => void handleSync()}
          disabled={runningSync}
        >
          {runningSync ? t('warframeAdmin.sync.running') : t('warframeAdmin.sync.run')}
        </button>
      </div>
      {error ? (
        <p className="text-danger text-sm" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
