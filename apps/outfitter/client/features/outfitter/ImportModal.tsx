import { apiFetch, Button, Modal, SelectDropdown } from '@dark-avian-labs/ui';
import type { ImportMode, ImportPlan } from '@shared/worImport';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

type Props = {
  open: boolean;
  onClose: () => void;
  onImported: () => Promise<void>;
};

const MODE_VALUES: ImportMode[] = ['sync', 'restore', 'skip'];

export function ImportModal({ open, onClose, onImported }: Props) {
  const { t } = useTranslation();
  const modes = MODE_VALUES.map((value) => ({ value, label: t(`import.modes.${value}`) }));
  const countLine = (add: number, update: number, unchanged: number, rejected: number): string =>
    t('import.countLine', { add, update, unchanged, rejected });
  const [file, setFile] = useState<unknown>(null);
  const [fileName, setFileName] = useState('');
  const [gearMode, setGearMode] = useState<ImportMode>('sync');
  const [artifactMode, setArtifactMode] = useState<ImportMode>('sync');
  const [plus16, setPlus16] = useState(true);
  const [plan, setPlan] = useState<ImportPlan | null>(null);
  const [deleteMissing, setDeleteMissing] = useState(false);
  const [confirmedWipe, setConfirmedWipe] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  function resetPlan(): void {
    setPlan(null);
    setDeleteMissing(false);
    setConfirmedWipe(false);
    setError(null);
  }

  async function readFile(picked: File): Promise<void> {
    resetPlan();
    setFileName(picked.name);
    try {
      setFile(JSON.parse(await picked.text()) as unknown);
    } catch {
      setFile(null);
      setError(t('import.notJson'));
    }
  }

  function payload(apply: boolean) {
    return {
      file,
      gear_mode: gearMode,
      artifact_mode: artifactMode,
      gear_plus_16_only: plus16,
      delete_missing: apply && deleteMissing,
    };
  }

  async function preview(): Promise<void> {
    if (!file) return;
    setBusy(true);
    setError(null);
    try {
      const response = await apiFetch('/api/import/preview', {
        method: 'POST',
        body: JSON.stringify(payload(false)),
      });
      const body = (await response.json().catch(() => null)) as
        | (ImportPlan & { error?: string })
        | null;
      if (!response.ok || !body || body.error) {
        setPlan(null);
        setError(body?.error ?? t('import.unreadable'));
        return;
      }
      setPlan(body);
    } catch {
      setError(t('import.unreachable'));
    } finally {
      setBusy(false);
    }
  }

  async function apply(): Promise<void> {
    if (!file || !plan) return;
    setBusy(true);
    setError(null);
    try {
      const response = await apiFetch('/api/import', {
        method: 'POST',
        body: JSON.stringify(payload(true)),
      });
      const body = (await response.json().catch(() => null)) as { error?: string } | null;
      if (!response.ok) {
        setError(body?.error ?? t('import.failed'));
        return;
      }
      await onImported();
      onClose();
    } catch {
      setError(t('import.unreachable'));
    } finally {
      setBusy(false);
    }
  }

  const needsWipe = gearMode === 'restore' || artifactMode === 'restore';
  const showDeletes = Boolean(plan && !plus16 && (gearMode === 'sync' || artifactMode === 'sync'));
  const missing = [
    ...(gearMode === 'sync' ? (plan?.gear.missing ?? []) : []),
    ...(artifactMode === 'sync' ? (plan?.artifacts.missing ?? []) : []),
  ];

  return (
    <Modal open={open} onClose={onClose} className="glass-modal-surface max-w-2xl">
      <h2>{t('import.title')}</h2>
      <p className="text-muted mt-1 text-sm">{t('import.intro')}</p>
      <label className="form-group mt-4 block">
        <span>gear.json</span>
        <input
          className="form-input mt-1 w-full"
          type="file"
          accept="application/json,.json"
          onChange={(event) => {
            const picked = event.target.files?.[0];
            if (picked) void readFile(picked);
          }}
        />
      </label>
      {fileName ? <p className="text-muted mt-1 text-sm">{fileName}</p> : null}
      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <div className="form-group block">
          <span>{t('import.gear')}</span>
          <SelectDropdown
            className="mt-1 w-full"
            value={gearMode}
            buttonAriaLabel={t('import.gearMode')}
            preserveOrder
            options={modes}
            onChange={(value) => {
              setGearMode(value as ImportMode);
              resetPlan();
            }}
          />
        </div>
        <div className="form-group block">
          <span>{t('import.artifacts')}</span>
          <SelectDropdown
            className="mt-1 w-full"
            value={artifactMode}
            buttonAriaLabel={t('import.artifactMode')}
            preserveOrder
            options={modes}
            onChange={(value) => {
              setArtifactMode(value as ImportMode);
              resetPlan();
            }}
          />
        </div>
      </div>
      <label className="mt-3 flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={plus16}
          onChange={(event) => {
            setPlus16(event.target.checked);
            resetPlan();
          }}
        />
        {t('import.plus16')}
      </label>
      {error ? <p className="text-danger mt-3 text-sm">{error}</p> : null}
      {plan ? (
        <div className="mt-4 grid gap-2 text-sm">
          {plan.warnings.map((warning) => (
            <p key={warning}>{warning}</p>
          ))}
          <p>
            {t('import.gearLine', {
              counts: countLine(
                plan.gear.add.length,
                plan.gear.update.length,
                plan.gear.unchanged,
                plan.gear.rejected.length,
              ),
            })}
          </p>
          <p>
            {t('import.artifactsLine', {
              counts: countLine(
                plan.artifacts.add.length,
                plan.artifacts.update.length,
                plan.artifacts.unchanged,
                plan.artifacts.rejected.length,
              ),
            })}
          </p>
          {plan.gear.rejected.length ? (
            <ul className="text-muted max-h-32 overflow-auto">
              {plan.gear.rejected.slice(0, 20).map((row) => (
                <li key={`g-${row.uid}`}>
                  {t('import.rejectedGear', { uid: row.uid, reason: row.reason })}
                </li>
              ))}
            </ul>
          ) : null}
          {plan.artifacts.rejected.length ? (
            <ul className="text-muted max-h-32 overflow-auto">
              {plan.artifacts.rejected.slice(0, 20).map((row) => (
                <li key={`a-${row.uid}`}>
                  {t('import.rejectedArtifact', { uid: row.uid, reason: row.reason })}
                </li>
              ))}
            </ul>
          ) : null}
          {plan.unknown_hero_ids.length ? (
            <p className="text-muted">
              {t('import.heroIds', { ids: plan.unknown_hero_ids.join(', ') })}
            </p>
          ) : null}
          {showDeletes && missing.length ? (
            <div>
              <p>{t('import.onlyInOutfitter', { count: missing.length })}</p>
              <ul className="text-muted max-h-32 overflow-auto">
                {missing.slice(0, 30).map((row) => (
                  <li key={row.id}>{row.label}</li>
                ))}
              </ul>
              <label className="mt-2 flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={deleteMissing}
                  onChange={(event) => setDeleteMissing(event.target.checked)}
                />
                {t('import.deleteThese')}
              </label>
            </div>
          ) : null}
          {needsWipe ? (
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={confirmedWipe}
                onChange={(event) => setConfirmedWipe(event.target.checked)}
              />
              {gearMode === 'restore' && artifactMode === 'restore'
                ? t('import.wipeBoth', {
                    gear: plan.gear.wipe_count,
                    artifacts: plan.artifacts.wipe_count,
                  })
                : gearMode === 'restore'
                  ? t('import.wipeGear', { count: plan.gear.wipe_count })
                  : t('import.wipeArtifacts', { count: plan.artifacts.wipe_count })}
            </label>
          ) : null}
        </div>
      ) : null}
      <div className="modal-actions">
        <Button variant="cancel" onClick={onClose}>
          {t('common.cancel')}
        </Button>
        <Button variant="accent" disabled={!file || busy} onClick={() => void preview()}>
          {t('import.preview')}
        </Button>
        <Button
          variant="accent"
          disabled={!plan || busy || (needsWipe && !confirmedWipe)}
          onClick={() => void apply()}
        >
          {t('page.import')}
        </Button>
      </div>
    </Modal>
  );
}
