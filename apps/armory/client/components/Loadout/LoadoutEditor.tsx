import { apiFetch, ConfirmModal, MaterialSymbol, Modal, SelectDropdown } from '@dark-avian-labs/ui';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';

import { APP_PATHS, buildLoadoutPath, buildNewPath, buildReadOnlyPath } from '../../app/paths';
import { useBuildStorage } from '../../hooks/useBuildStorage';
import { useLoadoutStorage, LOADOUT_SLOT_TYPES } from '../../hooks/useLoadoutStorage';
import type { BuildVisibility } from '../../types/warframe';
import { readApiErrorMessage } from '../../utils/apiError';
import { formatLoadoutSlotTypeLabel, getSlotTypeForBuild } from '../../utils/buildCatalogCategory';
import { enrichBuildFromCatalog } from '../../utils/enrichBuildFromCatalog';
import { loadEquipmentLookup, type EquipmentPolaritySource } from '../../utils/loadEquipmentLookup';
import { TAB_ORDER, HIDDEN_EMPTY_TABS } from '../BuildsCatalog/buildsCatalogUtils';
import { EquipmentGridModal } from '../Layout/EquipmentGridModal';
import { EquipmentThumb } from '../shared/EquipmentThumb';
import { LoadoutBuildSummaryCard } from './LoadoutDetailPage';

export function LoadoutEditor() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { loadoutId: id = '' } = useParams();
  const [params] = useSearchParams();
  const storage = useLoadoutStorage();
  const library = useBuildStorage();
  const loadout = storage.getLoadout(id);
  const [lookup, setLookup] = useState<Record<string, EquipmentPolaritySource>>();
  const [selectedSlot, setSlot] = useState('');
  const [candidate, setCandidate] = useState(params.get('candidate') || '');
  const [query, setQuery] = useState('');
  const [dialog, setDialog] = useState<
    'details' | 'publish' | 'remove' | 'copy' | 'equipment' | null
  >(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    void loadEquipmentLookup().then(setLookup);
  }, []);
  const back = (
    <Link className="text-sm hover:underline" to={APP_PATHS.myBuilds + '?tab=loadouts'}>
      ← {t('loadouts.title')}
    </Link>
  );
  if (storage.loading || library.loading || !lookup) return <p>{t('common.loading')}</p>;
  if (!loadout || library.error || (library.builds.length > 0 && !Object.keys(lookup).length))
    return (
      <div>
        {back}
        <p role="alert">{storage.error || library.error || t('loadouts.loadFailed')}</p>
      </div>
    );
  const builds = library.builds.map((b) => enrichBuildFromCatalog(b, lookup));
  const byId = new Map(builds.map((b) => [b.id, b]));
  const slots = new Map(loadout.builds.map((x) => [x.slot_type, byId.get(x.build_id)]));
  const primarySlots: string[] = LOADOUT_SLOT_TYPES.slice(0, 6).map((x) => x.key);
  const types = new Set([
    ...primarySlots,
    ...slots.keys(),
    ...builds.flatMap((b) => getSlotTypeForBuild(b, lookup) ?? []),
    ...LOADOUT_SLOT_TYPES.slice(6).map((x) => x.key),
    'necramech',
  ]);
  const suggested = byId.get(candidate);
  const slot =
    selectedSlot ||
    (suggested && getSlotTypeForBuild(suggested, lookup)) ||
    [...types].find((key) => key === params.get('slot')) ||
    'warframe';
  function selectSlot(key: string) {
    setSlot(key);
    setCandidate('');
    setQuery('');
    setError('');
    if (window.matchMedia('(max-width:1023px)').matches)
      requestAnimationFrame(() => document.getElementById('slot-picker')?.scrollIntoView());
  }
  const choices = builds.filter((b) => getSlotTypeForBuild(b, lookup) === slot);
  const filtered = choices.filter((b) =>
    (b.name + ' ' + b.equipment_name).toLowerCase().includes(query.trim().toLowerCase()),
  );
  const current = slots.get(slot);
  const preview = choices.find((b) => b.id === candidate) ?? current;
  const label = formatLoadoutSlotTypeLabel(slot);
  const tab = TAB_ORDER.find((k) => k === slot.replace('special_', ''));
  const blocked = loadout.visibility !== 'private' && preview?.visibility === 'private';
  const path = buildLoadoutPath(id);
  const affected = [...slots.values()]
    .filter((b) => b?.visibility !== 'public')
    .map((b) => b?.name)
    .join(', ');
  async function run(action: () => Promise<unknown>) {
    if (busy) return;
    setBusy(true);
    setError('');
    if (dialog !== 'details') setDialog(null);
    try {
      await action();
      setDialog(null);
      setSlot(slot);
      setCandidate('');
      setQuery('');
    } catch (e) {
      setError(e instanceof Error ? e.message : t('loadouts.updateFailed'));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="mx-auto max-w-[1200px] space-y-4">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0 space-y-2">
          {back}
          <h1 className="display-title text-3xl tracking-tight break-words sm:text-4xl">
            {loadout.name}
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <SelectDropdown
            className="w-32"
            value={loadout.visibility}
            options={['private', 'unlisted', 'public'].map((value) => ({
              value,
              label: t('visibility.' + value),
            }))}
            buttonAriaLabel={t('loadouts.visibility')}
            disabled={busy}
            onChange={(v) => {
              if (v === 'public' && [...slots.values()].some((b) => b?.visibility === 'private'))
                setDialog('publish');
              else void run(() => storage.updateLoadout(id, { visibility: v as BuildVisibility }));
            }}
          />
          <button
            className="btn btn-secondary bg-glass"
            disabled={busy}
            onClick={() => {
              setError('');
              setDialog('details');
            }}
          >
            {t('loadouts.manage')}
          </button>
          <button
            className="btn btn-secondary bg-glass"
            disabled={busy}
            onClick={() => setDialog('copy')}
          >
            {t('library.duplicate')}
          </button>
          <Link className="btn btn-accent bg-glass" to={path}>
            {t('builder.preview')}
          </Link>
        </div>
      </header>
      {loadout.description && (
        <p className="glass-shell p-4 text-sm break-words whitespace-pre-wrap">
          {loadout.description}
        </p>
      )}
      {error && (
        <p role="alert" className="glass-shell text-danger p-4">
          {error}
        </p>
      )}
      <div className="grid items-start gap-4 lg:grid-cols-[1.05fr_1fr]">
        <div className="glass-shell">
          {[...types]
            .filter((key) => primarySlots.includes(key) || slots.has(key) || slot === key)
            .map((key) => {
              const b = slots.get(key);
              return (
                <button
                  key={key}
                  type="button"
                  className="library-row aria-pressed:bg-accent-weak w-full text-left"
                  disabled={busy}
                  aria-pressed={slot === key}
                  onClick={() => selectSlot(key)}
                >
                  {b ? (
                    <EquipmentThumb build={b} />
                  ) : (
                    <span className="rounded-ui border-glass-border text-muted grid size-12 shrink-0 place-items-center border border-dashed text-xl">
                      +
                    </span>
                  )}
                  <span className="min-w-0 flex-1">
                    <span className="text-muted block text-xs">
                      {formatLoadoutSlotTypeLabel(key)}
                    </span>
                    <strong className="block truncate">{b?.name ?? t('common.empty')}</strong>
                    {b && (
                      <span className="text-muted block truncate text-xs">{b.equipment_name}</span>
                    )}
                  </span>
                  <span className="text-accent text-sm">{b ? t('library.swap') : '+'}</span>
                </button>
              );
            })}
          <div className="p-3">
            <SelectDropdown
              className="max-w-full"
              value=""
              placeholder={t('library.slot')}
              options={[...types]
                .filter((key) => !primarySlots.includes(key) && !slots.has(key))
                .map((value) => ({
                  value,
                  label: formatLoadoutSlotTypeLabel(value),
                }))}
              buttonAriaLabel={t('library.slot')}
              disabled={busy}
              onChange={selectSlot}
            />
          </div>
        </div>
        <div id="slot-picker" className="min-w-0 scroll-mt-4 space-y-4" aria-busy={busy}>
          <div className="glass-shell space-y-3 p-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-xl font-semibold">{label}</h2>
              {tab && (tab === 'companion_weapon' || !HIDDEN_EMPTY_TABS.has(tab)) && (
                <button
                  className="btn btn-secondary btn-sm"
                  disabled={busy}
                  onClick={() => setDialog('equipment')}
                >
                  {t('nav.addBuild')}
                </button>
              )}
            </div>
            {choices.length > 4 && (
              <input
                type="search"
                className="form-input w-full"
                value={query}
                aria-label={t('library.search')}
                placeholder={t('library.search')}
                onChange={(e) => setQuery(e.target.value)}
              />
            )}
            <div className="max-h-64 overflow-auto">
              {!filtered.length && <p className="text-muted text-sm">{t('library.noMatch')}</p>}
              {filtered.map((b) => (
                <button
                  key={b.id}
                  disabled={busy}
                  className="library-row aria-pressed:text-accent w-full text-left"
                  aria-pressed={preview?.id === b.id}
                  onClick={() => setCandidate(b.id)}
                >
                  <EquipmentThumb build={b} />
                  <span className="min-w-0 flex-1">
                    <strong className="block truncate">{b.name}</strong>
                    <span className="text-muted block truncate text-xs">
                      {b.equipment_name} · {t('visibility.' + (b.visibility ?? 'private'))}
                    </span>
                  </span>
                  {current?.id === b.id ? (
                    t('library.linked')
                  ) : preview === b ? (
                    <MaterialSymbol name="check" />
                  ) : (
                    '›'
                  )}
                </button>
              ))}
            </div>
            {preview && preview !== current ? (
              <>
                <p className="text-muted text-sm">
                  {blocked
                    ? t('library.private')
                    : current
                      ? t('library.replace', { name: current.name })
                      : t('library.linkHint')}
                </p>
                <button
                  className="btn btn-accent w-full"
                  disabled={blocked || busy}
                  onClick={() =>
                    void run(() => storage.linkBuild(id, preview.id, slot, current?.id))
                  }
                >
                  {current ? t('library.swap') : t('loadouts.linkBuild')} · {preview.name}
                </button>
              </>
            ) : (
              current && (
                <button
                  className="text-muted hover:text-danger text-sm"
                  disabled={busy}
                  onClick={() => setDialog('remove')}
                >
                  {t('loadouts.unlinkSlot', { slotLabel: label })}
                </button>
              )
            )}
          </div>
          {preview && (
            <LoadoutBuildSummaryCard
              key={preview.id}
              build={preview}
              buildHref={buildReadOnlyPath(preview.id)}
              slotLabel={label}
              equipmentRow={lookup[preview.equipment_unique_name]}
            />
          )}
        </div>
      </div>
      {dialog === 'equipment' && tab && (
        <EquipmentGridModal
          initialTab={tab}
          onClose={() => setDialog(null)}
          onSelect={(type, unique) =>
            navigate(
              buildNewPath(type, unique) + '?' + new URLSearchParams({ fromLoadout: id, slot }),
            )
          }
        />
      )}
      {dialog === 'details' && (
        <Modal
          open
          className="glass-modal-surface max-w-xl p-5"
          ariaLabelledBy="details-title"
          onClose={() => setDialog(null)}
        >
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              const data = new FormData(e.currentTarget);
              void run(() =>
                storage.updateLoadout(id, {
                  name: String(data.get('name')).trim(),
                  description: String(data.get('notes')),
                }),
              );
            }}
          >
            <h2 id="details-title" className="text-xl">
              {t('loadouts.manage')}
            </h2>
            <input
              required
              className="form-input w-full"
              aria-label={t('loadouts.namePlaceholder')}
              name="name"
              defaultValue={loadout.name}
            />
            <textarea
              name="notes"
              className="form-input min-h-40 w-full"
              aria-label={t('loadouts.description')}
              placeholder={t('loadouts.descriptionPlaceholder')}
              defaultValue={loadout.description}
            />
            <div className="flex justify-end gap-2">
              <button type="button" className="btn btn-secondary" onClick={() => setDialog(null)}>
                {t('common.cancel')}
              </button>
              {error && (
                <p role="alert" className="text-danger text-sm">
                  {error}
                </p>
              )}
              <button disabled={busy} className="btn btn-accent">
                {t('common.save')}
              </button>
            </div>
          </form>
        </Modal>
      )}
      <ConfirmModal
        open={dialog === 'remove' || dialog === 'publish' || dialog === 'copy'}
        title={loadout.name}
        message={
          dialog === 'publish'
            ? t('library.publish') + ' ' + affected
            : dialog === 'copy'
              ? t('library.copyHint')
              : t('loadouts.unlinkSlot', { slotLabel: label })
        }
        confirmLabel={
          dialog === 'publish'
            ? t('loadouts.publishAll')
            : dialog === 'copy'
              ? t('library.duplicate')
              : t('library.unlink')
        }
        onCancel={() => setDialog(null)}
        onConfirm={() =>
          void run(async () => {
            if (dialog === 'remove' && current) await storage.unlinkBuild(id, slot, current.id);
            if (dialog === 'publish') {
              await storage.publishLoadout(id);
              await library.refresh();
            }
            if (dialog === 'copy') {
              const res = await apiFetch('/api/loadouts/' + id + '/copy', {
                method: 'POST',
                body: '{}',
              });
              if (!res.ok) throw Error(await readApiErrorMessage(res, t('loadouts.createFailed')));
              const data = await res.json();
              await Promise.all([storage.refresh(), library.refresh()]);
              navigate(buildLoadoutPath(String(data.id)) + '/edit');
            }
          })
        }
      />
    </div>
  );
}
