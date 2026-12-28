import { useLocale } from '@dark-avian-labs/ui';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useSearchParams } from 'react-router';

import { buildEquipmentBuildsListPath } from '../../app/paths';
import { useApi } from '../../hooks/useApi';
import type { EquipmentType } from '../../types/warframe';
import { localizedName } from '../../utils/localizedText';
import { normalizeEquipmentName } from '../../utils/specialItems';
import { CatalogSkeleton } from '../ui/skeletons';
import { ExploreResults } from './BuildsByEquipmentPage';
import {
  catalogKeyForItem,
  HIDDEN_EMPTY_TABS,
  loadEquipmentItemsForTab,
  TAB_LABELS,
  TAB_ORDER,
  type EquipmentItem,
} from './buildsCatalogUtils';

export type CatalogEntry = {
  equipment_type: EquipmentType;
  equipment_unique_name: string;
  build_count: number;
  loadout_count: number;
};
const categories = TAB_ORDER.filter(
  (key) => key === 'companion_weapon' || !HIDDEN_EMPTY_TABS.has(key),
);

export function BuildsCatalogPage() {
  const { t } = useTranslation();
  const [params] = useSearchParams();
  const tab = params.get('tab');
  const view = tab === 'loadouts' || tab === 'latest' ? tab : 'equipment';
  const { data, error, loading } = useApi<{ entries: CatalogEntry[] }>(
    view === 'latest' ? null : '/api/builds/catalog',
  );
  return (
    <div className="mx-auto max-w-[1200px] space-y-5">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="display-title text-3xl tracking-tight sm:text-4xl">{t('nav.builds')}</h1>
        <nav className="explore-switch">
          {['equipment', 'loadouts', 'latest'].map((key) => (
            <Link aria-current={key === view ? 'page' : undefined} key={key} to={'?tab=' + key}>
              {t('explore.' + key)}
            </Link>
          ))}
        </nav>
      </header>
      {error ? (
        <p role="alert">{error}</p>
      ) : loading ? (
        <CatalogSkeleton chrome={false} label={t('catalog.loading')} />
      ) : view === 'equipment' ? (
        <Equipment entries={data?.entries ?? []} />
      ) : (
        <ExploreResults key={view} view={view} entries={data?.entries ?? []} />
      )}
    </div>
  );
}
function Equipment({ entries }: { entries: CatalogEntry[] }) {
  const { t } = useTranslation();
  const locale = useLocale();
  const [params] = useSearchParams();
  const category = categories.find((key) => key === params.get('category')) ?? 'warframe';
  const [items, setItems] = useState<EquipmentItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  useEffect(() => {
    let alive = true;
    setLoading(true);
    setError(false);
    void loadEquipmentItemsForTab(category)
      .then((rows) => {
        if (alive) setItems(rows);
      })
      .catch(() => {
        if (alive) setError(true);
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [category]);
  const counts = new Map(
    entries.map((e) => [catalogKeyForItem(e.equipment_type, e.equipment_unique_name), e]),
  );
  const cards = items.flatMap((item) => {
    const type = (item.selection_type ?? category) as EquipmentType;
    const entry = counts.get(catalogKeyForItem(type, item.unique_name));
    if (!entry) return [];
    const name = normalizeEquipmentName(localizedName(item, locale));
    const path =
      buildEquipmentBuildsListPath(type, item.unique_name, item.name) + '&category=' + category;
    return [
      <Link key={item.unique_name} to={path} className="loadout-tile glass-shell group text-center">
        <div className="loadout-art">
          <span aria-hidden className="loadout-initials">
            {name.slice(0, 2).toUpperCase()}
          </span>
          {item.image_path && (
            <img
              loading="lazy"
              alt=""
              src={'/images' + item.image_path}
              onError={(e) => (e.currentTarget.hidden = true)}
            />
          )}
        </div>
        <div className="p-3">
          <h2 className="group-hover:text-accent font-semibold">{name}</h2>
          <p className="text-muted mt-1 text-xs">
            {t('explore.buildCount', { count: entry.build_count })}
            {entry.loadout_count > 0 &&
              ' · ' + t('explore.loadoutCount', { count: entry.loadout_count })}
          </p>
        </div>
      </Link>,
    ];
  });
  return (
    <>
      <nav className="explore-switch flex-wrap" aria-label={t('catalog.categories')}>
        {categories.map((key) => (
          <Link
            key={key}
            aria-current={category === key ? 'page' : undefined}
            to={'?category=' + key}
          >
            {TAB_LABELS[key]}
          </Link>
        ))}
      </nav>
      {loading ? (
        <CatalogSkeleton chrome={false} label={t('catalog.loadingEquipment')} />
      ) : error ? (
        <p role="alert">{t('catalog.equipmentLoadFailed')}</p>
      ) : cards.length ? (
        <div className="explore-equipment grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
          {cards}
        </div>
      ) : (
        <p className="glass-shell p-8 text-center">{t('catalog.emptyCategory')}</p>
      )}
    </>
  );
}
