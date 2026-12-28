import { MaterialSymbol, Modal } from '@dark-avian-labs/ui';
import { useLocale } from '@dark-avian-labs/ui';
import { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';

import { localizedName } from '../../utils/localizedText';
import { normalizeEquipmentName } from '../../utils/specialItems';
import {
  CATEGORY_API,
  HIDDEN_EMPTY_TABS,
  loadEquipmentItemsForTab,
  TAB_LABELS,
  TAB_ORDER,
  type EquipmentItem,
  type EquipmentPickerTab,
} from '../BuildsCatalog/buildsCatalogUtils';
import { EquipmentArt } from '../shared/EquipmentArt';

interface EquipmentGridModalProps {
  initialTab?: EquipmentPickerTab;
  onSelect: (equipmentType: string, uniqueName: string, displayName: string) => void;
  onClose: () => void;
}

export function EquipmentGridModal({
  onSelect,
  onClose,
  initialTab = 'warframe',
}: EquipmentGridModalProps) {
  const { t } = useTranslation();
  const locale = useLocale();
  const [activeTab, setActiveTab] = useState<EquipmentPickerTab>(initialTab);
  const [items, setItems] = useState<EquipmentItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const visibleTabs = TAB_ORDER.filter(
    (tab) => tab === 'companion_weapon' || !HIDDEN_EMPTY_TABS.has(tab),
  );

  useEffect(() => {
    const url = CATEGORY_API[activeTab];
    if (!url) {
      setItems([]);
      setError(null);
      setLoading(false);
      return;
    }

    let alive = true;
    setLoading(true);
    setError(null);
    void (async () => {
      try {
        const list = await loadEquipmentItemsForTab(activeTab);
        if (!alive) return;
        setItems(list);
        setError(null);
      } catch (err: unknown) {
        if (!alive) return;
        const message = err instanceof Error ? err.message : t('equipmentPicker.loadFailed');
        setError(message);
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, [activeTab]);

  const query = search.trim().toLowerCase();
  const filtered = items.filter(
    (i) =>
      normalizeEquipmentName(i.name).toLowerCase().includes(query) ||
      (i.name_de ?? '').toLowerCase().includes(query),
  );

  return (
    <Modal
      open
      onClose={onClose}
      className="glass-modal-surface equipment-picker-modal p-3 shadow-2xl sm:p-6"
      ariaLabelledBy="equipment-grid-title"
    >
      <div className="flex h-[82dvh] flex-col">
        <div className="mb-4 flex items-center justify-between">
          <div>
            <h2 id="equipment-grid-title" className="text-foreground text-lg font-semibold">
              {t('equipmentPicker.title')}
            </h2>
          </div>
          <button
            type="button"
            className="icon-toggle-btn h-10 w-10 text-lg"
            onClick={onClose}
            aria-label={t('equipmentPicker.close')}
          >
            <MaterialSymbol name="close" style={{ fontSize: 22 }} />
          </button>
        </div>

        <div
          className="explore-switch mb-3 shrink-0 flex-wrap max-sm:flex-nowrap max-sm:whitespace-nowrap"
          role="group"
          aria-label={t('catalog.categories')}
        >
          {visibleTabs.map((t) => (
            <button
              key={t}
              type="button"
              aria-pressed={activeTab === t}
              onClick={() => {
                setActiveTab(t);
              }}
            >
              {TAB_LABELS[t]}
            </button>
          ))}
        </div>

        <input
          id="armory-equipment-grid-search"
          name="search"
          type="search"
          autoComplete="off"
          aria-label={t('equipmentPicker.search')}
          placeholder={t('common.searchPlaceholder')}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="form-input mb-4 w-full shrink-0"
          autoFocus
        />

        <div key={activeTab} className="custom-scroll min-h-0 overflow-y-auto">
          {loading ? (
            <div className="flex h-32 items-center justify-center">
              <p className="text-muted text-sm">{t('common.loading')}</p>
            </div>
          ) : error ? (
            <div className="flex h-32 items-center justify-center">
              <p className="text-danger text-sm">
                {t('equipmentPicker.loadFailedPrefix')} {error}
              </p>
            </div>
          ) : filtered.length === 0 ? (
            <div className="flex h-32 items-center justify-center">
              <p className="text-muted text-sm">
                {items.length === 0 ? t('equipmentPicker.noData') : t('equipmentPicker.noResults')}
              </p>
            </div>
          ) : (
            <div className="explore-equipment equipment-picker-grid grid gap-3 p-1">
              {filtered.map((item) => {
                const name = normalizeEquipmentName(localizedName(item, locale));
                return (
                  <button
                    key={item.unique_name}
                    type="button"
                    onClick={() =>
                      onSelect(
                        item.selection_type ?? activeTab,
                        item.unique_name,
                        normalizeEquipmentName(item.name),
                      )
                    }
                    className="loadout-tile glass-shell group flex flex-col text-center"
                    aria-label={t('equipmentPicker.select', {
                      name,
                    })}
                  >
                    <EquipmentArt name={name} imagePath={item.image_path} />
                    <span className="group-hover:text-accent my-auto w-full p-2 text-sm font-semibold wrap-anywhere">
                      {name}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </Modal>
  );
}
