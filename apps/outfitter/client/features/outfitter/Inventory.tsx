import { ConfirmModal, MaterialSymbol, Modal, SelectDropdown } from '@dark-avian-labs/ui';
import { useEffect, useRef, useState, useMemo, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

export function Inventory<
  T extends {
    id: number | string;
    equipped_hero_slug?: string | null;
    equipped_hero_name?: string | null;
    equipped_hero_portrait?: string | null;
  },
>({
  kind,
  initialId,
  toolbar,
  empty,
  items,
  total,
  filters,
  reset,
  onAdd,
  onEdit,
  onDelete,
  renderTile,
  renderDetails,
}: {
  kind: 'gear' | 'artifacts' | 'reroll' | 'equipment';
  initialId?: T['id'];
  toolbar?: ReactNode;
  empty?: string;
  items: T[];
  total: number;
  filters: ReactNode;
  reset: () => void;
  onAdd?: () => void;
  onEdit?: (item: T) => void;
  onDelete?: (id: number) => Promise<void>;
  renderTile: (item: T) => ReactNode;
  renderDetails: (item: T) => ReactNode;
}) {
  const { t } = useTranslation();
  const [equipped, setEquipped] = useState('');
  const initialTile = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!matchMedia('(max-width: 840px)').matches)
      initialTile.current?.scrollIntoView({ block: 'nearest' });
  }, [initialId]);
  const [expanded, setExpanded] = useState(false);
  const [selected, setSelected] = useState<number | string | null>(initialId ?? null);
  const [mobile, setMobile] = useState(() => matchMedia('(max-width: 840px)').matches);
  useEffect(() => {
    const media = matchMedia('(max-width: 840px)');
    const update = () => {
      setMobile(media.matches);
      setSelected(null);
    };
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, []);
  const [confirm, setConfirm] = useState<T | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const shown = useMemo(
    () =>
      items.filter(
        (item) => !equipped || Boolean(item.equipped_hero_slug) === (equipped === 'yes'),
      ),
    [items, equipped],
  );
  const tiles = useMemo(() => shown.map(renderTile), [shown, renderTile]);
  const active = shown.find((item) => item.id === selected) ?? (mobile ? undefined : shown[0]);
  const form = kind === 'artifacts' ? 'artifactForm' : 'gearForm';
  const resetButton = (
    <button
      className="text-muted hover:text-accent px-2 text-sm"
      onClick={() => {
        setEquipped('');
        reset();
      }}
    >
      {t('inventory.reset')}
    </button>
  );
  const inspector = active && (
    <div key={active.id} className="inventory-detail">
      {mobile && (
        <button
          className="icon-toggle-btn absolute top-3 right-3 z-10"
          aria-label={t('common.close')}
          onClick={() => setSelected(null)}
        >
          <MaterialSymbol name="close" />
        </button>
      )}
      {renderDetails(active)}
      {onEdit && (
        <>
          {' '}
          <div className="inventory-owner">
            <span className="text-muted">{t('wearer.equippedBy')}</span>
            {active.equipped_hero_portrait && (
              <img
                onError={(e) => (e.currentTarget.hidden = true)}
                src={active.equipped_hero_portrait}
                alt=""
                className="size-8 rounded-full object-cover object-top"
              />
            )}
            <strong>
              {active.equipped_hero_name ?? active.equipped_hero_slug ?? t('inventory.free')}
            </strong>
          </div>
          <div className="flex gap-2">
            <button className="btn btn-accent flex-1" onClick={() => onEdit(active)}>
              <MaterialSymbol name="edit_document" />
              {t(form + '.editTitle')}
            </button>
            {onDelete && (
              <button
                className="btn btn-secondary hover:text-danger"
                disabled={busy}
                title={t('common.delete')}
                aria-label={t('common.delete')}
                onClick={() => {
                  setError('');
                  setConfirm(active);
                }}
              >
                <MaterialSymbol name="delete" />
              </button>
            )}
          </div>
        </>
      )}
      {error && (
        <p role="alert" className="text-danger text-sm">
          {error}
        </p>
      )}
    </div>
  );
  return (
    <div className="inventory-layout">
      <div className="min-w-0">
        <section className="glass-shell inventory-tools">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="display-title text-2xl">{t('tabs.' + kind)}</h1>
            <span className="text-muted mr-auto text-sm tabular-nums" aria-live="polite">
              {shown.length} / {total}
            </span>
            {mobile && (
              <button
                className="text-accent text-sm"
                aria-expanded={expanded}
                onClick={() => setExpanded(!expanded)}
              >
                {t('inventory.filters')} <MaterialSymbol name="keyboard_arrow_down" />
              </button>
            )}
            {!mobile && resetButton}
            {onAdd && (
              <button className="btn btn-accent" onClick={onAdd}>
                {t('common.add')}
              </button>
            )}
          </div>
          {toolbar}
          {(!mobile || expanded) && (
            <div className="inventory-filters">
              {filters}
              {kind !== 'equipment' && (
                <SelectDropdown
                  buttonAriaLabel={t('inventory.wear')}
                  value={equipped}
                  onChange={setEquipped}
                  options={[
                    { value: '', label: t('inventory.wear') },
                    { value: 'yes', label: t('wearer.equipped') },
                    { value: 'no', label: t('inventory.free') },
                  ]}
                />
              )}
              {mobile && resetButton}
            </div>
          )}
        </section>
        {shown.length === 0 ? (
          <p className="glass-shell text-muted p-8 text-center">
            {total ? t('inventory.noMatch') : (empty ?? t('inventory.empty'))}
          </p>
        ) : (
          <div className="glass-shell inventory-grid">
            {shown.map((item, i) => (
              <button
                type="button"
                className={
                  kind === 'equipment'
                    ? 'equipment-figure'
                    : kind === 'artifacts'
                      ? 'artifact-stamp'
                      : 'gear-stamp'
                }
                key={item.id}
                ref={item.id === initialId ? initialTile : undefined}
                aria-pressed={item === active}
                title={item.equipped_hero_name ?? undefined}
                data-equipped={item.equipped_hero_slug ? true : undefined}
                onClick={() => {
                  setError('');
                  setSelected(item.id);
                }}
              >
                {tiles[i]}
              </button>
            ))}
          </div>
        )}
      </div>
      {mobile ? (
        <Modal
          open={!!active}
          onClose={() => setSelected(null)}
          ariaLabelledBy="inspector-name"
          className="glass-modal-surface inventory-sheet"
        >
          {inspector}
        </Modal>
      ) : (
        active && (
          <aside
            key={active.id}
            aria-labelledby="inspector-name"
            className="inventory-side glass-shell"
          >
            {inspector}
          </aside>
        )
      )}
      <ConfirmModal
        open={!!confirm}
        title={t(form + '.deleteTitle')}
        message={t('common.irreversible')}
        confirmLabel={t('common.delete')}
        onCancel={() => setConfirm(null)}
        onConfirm={async () => {
          if (!confirm || busy || !onDelete || typeof confirm.id !== 'number') return;
          setConfirm(null);
          setBusy(true);
          try {
            await onDelete(confirm.id);
            setSelected(null);
          } catch {
            setError(t(kind === 'gear' ? 'page.errors.deleteGear' : 'page.errors.deleteArtifact'));
          } finally {
            setBusy(false);
          }
        }}
      />
    </div>
  );
}
