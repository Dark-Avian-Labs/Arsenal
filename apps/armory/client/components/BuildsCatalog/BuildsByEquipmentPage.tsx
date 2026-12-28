import { MaterialSymbol, SelectDropdown, useAuth, useLocale } from '@dark-avian-labs/ui';
import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useParams, useSearchParams } from 'react-router';

import { APP_PATHS, buildLoadoutPath, buildReadOnlyPath, userBuildsPath } from '../../app/paths';
import { useApi } from '../../hooks/useApi';
import { useBuildFavorites } from '../../hooks/useBuildFavorites';
import { EQUIPMENT_TYPE_LABELS, type StoredBuild } from '../../types/warframe';
import { displaySlot, loadoutRows } from '../../utils/buildCatalogCategory';
import { getUsedFormaCost } from '../../utils/buildFormaCost';
import { loadEquipmentLookup, type EquipmentPolaritySource } from '../../utils/loadEquipmentLookup';
import { pickLocalizedText } from '../../utils/localizedText';
import { resolveEquipmentDisplayName } from '../../utils/resolveEquipmentDisplayName';
import { isRivenMod } from '../../utils/riven';
import { EquipmentThumb } from '../shared/EquipmentThumb';
import { FormaMetricChips } from '../shared/FormaMetricChips';
import { EquipmentBuildsSkeleton } from '../ui/skeletons';
import type { CatalogEntry } from './BuildsCatalogPage';
import { TAB_LABELS, TAB_ORDER } from './buildsCatalogUtils';

type Author = { owner_username: string | null; owner_deleted: boolean };
type Build = Omit<StoredBuild, 'id'> & Author & { id: number; is_favorited: boolean };
type Loadout = Author & {
  id: string;
  name: string;
  updated_at: string;
  builds: {
    id: number;
    name: string;
    slot_type: string;
    equipment_unique_name: string;
    equipment_type: StoredBuild['equipment_type'];
  }[];
};
function Owner({ entry }: { entry: Author }) {
  const { t } = useTranslation();
  return entry.owner_username && !entry.owner_deleted ? (
    <Link to={userBuildsPath(entry.owner_username)} className="hover:text-accent relative">
      {t('builds.by')} {entry.owner_username}
    </Link>
  ) : (
    <span>{entry.owner_username || t('builds.anotherUser')}</span>
  );
}

export function BuildsByEquipmentPage() {
  const { t } = useTranslation();
  const { equipmentType = '', equipmentUniqueName = '' } = useParams();
  if (
    !equipmentUniqueName ||
    (!Object.hasOwn(EQUIPMENT_TYPE_LABELS, equipmentType) && equipmentType !== 'companion_weapon')
  )
    return <p>{t('catalog.invalidPath')}</p>;
  return (
    <ExploreResults
      key={equipmentUniqueName}
      view="by-equipment"
      type={equipmentType}
      unique={equipmentUniqueName}
    />
  );
}

export function ExploreResults({
  view,
  entries = [],
  type = '',
  unique = '',
}: {
  view: 'by-equipment' | 'latest' | 'loadouts';
  entries?: CatalogEntry[];
  type?: string;
  unique?: string;
}) {
  const { t } = useTranslation();
  const locale = useLocale();
  const { auth } = useAuth();
  const [params, setParams] = useSearchParams();
  const [lookup, setLookup] = useState<Record<string, EquipmentPolaritySource>>({});
  useEffect(() => {
    let alive = true;
    void loadEquipmentLookup().then((next) => {
      if (alive) setLookup(next);
    });
    return () => {
      alive = false;
    };
  }, []);
  const equipment = view === 'by-equipment';
  const lists = view === 'loadouts' || (equipment && params.get('tab') === 'loadouts');
  const selected = params.getAll('item');
  const page = Math.max(0, Number.parseInt(params.get('page') || '0', 10) || 0);
  const limit = equipment ? 500 : 100;
  const qs = new URLSearchParams({ limit: String(limit), offset: String(page * limit) });
  if (equipment) {
    qs.set('equipment_type', type);
    qs.set('equipment_unique_name', unique);
  }
  if (view === 'loadouts') for (const item of selected) qs.append('item', item);
  const { data, loading, error } = useApi<{
    builds: Build[];
    loadouts: Loadout[];
    moreBuilds: boolean;
    moreLoadouts: boolean;
  }>('/api/builds/' + view + '?' + qs);
  const [max, setMax] = useState('');
  const [incarnon, setIncarnon] = useState(false);
  const [noRiven, setNoRiven] = useState(false);
  const [sort, setSort] = useState('recent');
  const [favorites, setFavorites] = useState<Record<number, boolean>>({});
  const [favError, setFavError] = useState('');
  const { favoriteBusy, toggleFavorite } = useBuildFavorites();
  const builds = useMemo(
    () =>
      data?.builds.map((b) => ({
        ...b,
        forma: getUsedFormaCost({ ...b, id: String(b.id) }, lookup),
        riven: b.slots.some((s) => s.riven_config || isRivenMod(s.mod)),
      })) ?? [],
    [data, lookup],
  );
  const filteredPage = page > 0 || data?.moreBuilds;
  const available = builds.filter(
    (b) =>
      (!max || b.forma.total <= Number(max)) &&
      (!incarnon || b.incarnonEnabled) &&
      (!noRiven || !b.riven),
  );
  if (sort === 'forma') available.sort((a, b) => a.forma.total - b.forma.total);
  if (sort === 'name') available.sort((a, b) => a.name.localeCompare(b.name));
  const name = (key: string, storedName?: string) =>
    resolveEquipmentDisplayName(key, {
      catalogName: pickLocalizedText(lookup[key]?.name, lookup[key]?.name_de, locale),
      storedName: storedName || key.split('/').pop(),
    });
  const thumb = (key: string, storedName?: string) => ({
    equipment_name: name(key, storedName),
    equipment_image: lookup[key]?.image_path ? '/images' + lookup[key].image_path : undefined,
  });
  const category =
    TAB_ORDER.find((k) => k === params.get('category')) ?? TAB_ORDER.find((k) => k === type);
  const display = name(unique, params.get('name') ?? builds[0]?.equipment_name);
  const options = entries
    .filter((e) => e.loadout_count && !selected.includes(e.equipment_unique_name))
    .map((e) => ({ label: name(e.equipment_unique_name), value: e.equipment_unique_name }))
    .sort((a, b) => a.label.localeCompare(b.label));
  function changeItems(items: string[]) {
    setParams({ tab: 'loadouts', item: items });
  }
  if (loading) return <EquipmentBuildsSkeleton label={t('catalog.loading')} />;
  if (error || !data) return <p role="alert">{error ?? t('catalog.loadFailed')}</p>;
  const hasNext = lists ? data.moreLoadouts : data.moreBuilds;
  const count = lists ? data.loadouts.length : data.builds.length;
  return (
    <div className="mx-auto max-w-[1200px] space-y-4">
      {equipment && (
        <header className="flex items-center justify-between gap-4">
          <div className="min-w-0">
            <Link
              className="btn btn-secondary bg-surface-400 mb-1 inline-flex items-center gap-1 text-sm"
              to={APP_PATHS.buildsExplore + '?category=' + (category ?? 'warframe')}
            >
              <MaterialSymbol name="arrow_back" />
              {t('nav.builds')}
            </Link>
            <h1 className="display-title my-2 text-3xl tracking-tight break-words sm:text-4xl">
              {display}
            </h1>
            <p className="text-sm">
              {category && TAB_LABELS[category]}
              {lookup[unique]?.mastery_req != null && ' · MR ' + lookup[unique].mastery_req}
            </p>
          </div>
          {lookup[unique]?.image_path && (
            <img
              className="h-28 w-1/3 object-contain drop-shadow-lg sm:h-36"
              src={'/images' + lookup[unique].image_path}
              alt=""
              onError={(e) => (e.currentTarget.hidden = true)}
            />
          )}
        </header>
      )}
      <section className="glass-shell">
        <div className="flex flex-wrap items-center justify-between gap-3 p-4">
          {equipment ? (
            <nav className="explore-switch">
              {[false, true].map((list) => (
                <button
                  key={String(list)}
                  aria-pressed={lists === list}
                  onClick={() => {
                    const next = new URLSearchParams(params);
                    next.delete('page');
                    next.set('tab', list ? 'loadouts' : 'builds');
                    setParams(next);
                  }}
                >
                  {list ? t('loadouts.title') : t('library.builds')}{' '}
                  <span className="ml-1 opacity-70">
                    {list ? data.loadouts.length : builds.length}
                  </span>
                </button>
              ))}
            </nav>
          ) : (
            <h2 className="text-lg font-semibold">
              {lists ? t('loadouts.public') : t('explore.recent')}
            </h2>
          )}
          {lists ? (
            !equipment && (
              <div className="flex min-w-0 flex-wrap items-center gap-2">
                {selected.map((item) => (
                  <button
                    key={item}
                    className="btn btn-secondary btn-sm"
                    onClick={() => changeItems(selected.filter((x) => x !== item))}
                  >
                    {name(item)} ×
                  </button>
                ))}
                {options.length > 0 && selected.length < 16 && (
                  <SelectDropdown
                    placement="floating"
                    className="w-56 max-w-full"
                    value=""
                    options={options}
                    placeholder={t('explore.includes')}
                    buttonAriaLabel={t('explore.includes')}
                    onChange={(v) => changeItems([...selected, v])}
                  />
                )}
              </div>
            )
          ) : (
            <div className="flex flex-wrap items-center gap-3 text-sm">
              <label>
                {t('explore.max')}{' '}
                <input
                  className="form-input w-16"
                  type="number"
                  placeholder="∞"
                  min="0"
                  max="99"
                  value={max}
                  onChange={(e) => setMax(e.target.value)}
                />
              </label>
              {(!equipment || builds.some((b) => b.riven)) && (
                <label>
                  <input
                    type="checkbox"
                    checked={noRiven}
                    onChange={(e) => setNoRiven(e.target.checked)}
                  />{' '}
                  {t('explore.noRiven')}
                </label>
              )}
              {(!equipment || builds.some((b) => b.incarnonEnabled)) && (
                <label>
                  <input
                    type="checkbox"
                    checked={incarnon}
                    onChange={(e) => setIncarnon(e.target.checked)}
                  />{' '}
                  Incarnon
                </label>
              )}
              <SelectDropdown
                className="w-40"
                value={sort}
                buttonAriaLabel={t('library.sort')}
                onChange={setSort}
                options={[
                  { value: 'recent', label: t('library.recent') },
                  { value: 'forma', label: t('explore.fewest') },
                  { value: 'name', label: t('library.name') },
                ]}
              />
            </div>
          )}
        </div>
        {!lists && filteredPage && (
          <p className="text-muted px-4 pb-3 text-xs">
            {t('explore.pageHint', { page: page + 1 })}
          </p>
        )}
        {favError && (
          <p role="alert" className="text-danger p-3">
            {favError}
          </p>
        )}
        {!(lists ? count : available.length) && (
          <p className="text-muted p-8 text-center">{t('library.noMatch')}</p>
        )}
        {lists ? (
          <div className="grid gap-3 px-4 pb-4 md:grid-cols-2 xl:grid-cols-3">
            {data.loadouts.map((l) => {
              const members = loadoutRows(
                l.builds.map((b) => ({
                  ...b,
                  slot_type: displaySlot(
                    b.slot_type,
                    { ...b, equipment_name: lookup[b.equipment_unique_name]?.name ?? '' },
                    lookup,
                  ),
                })),
              ).flat();
              const matching = members.find((b) => b.equipment_unique_name === unique);
              return (
                <article
                  className="explore-kit rounded-ui border-glass-border relative min-w-0 overflow-hidden border"
                  key={l.id}
                >
                  <div className="flex items-center justify-evenly gap-1 p-3">
                    {members.slice(0, 4).map((b) => (
                      <EquipmentThumb key={b.id} build={thumb(b.equipment_unique_name)} />
                    ))}
                  </div>
                  <div className="p-4">
                    <Link
                      className="explore-link text-lg font-semibold"
                      to={buildLoadoutPath(l.id)}
                    >
                      {l.name}
                    </Link>
                    <div className="text-muted text-xs">
                      <Owner entry={l} />
                    </div>
                    <p className="text-muted mt-2 text-sm break-words">
                      {members.map((b) => name(b.equipment_unique_name)).join(' · ')}
                    </p>
                    {matching && (
                      <Link
                        className="text-accent relative mt-3 block text-sm hover:underline"
                        to={buildReadOnlyPath(String(matching.id))}
                      >
                        {display} · {matching.name} →
                      </Link>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        ) : (
          available.map((b) => {
            const saved = favorites[b.id] ?? b.is_favorited;
            return (
              <div className="library-row relative" key={b.id}>
                {!equipment && (
                  <EquipmentThumb build={thumb(b.equipment_unique_name, b.equipment_name)} />
                )}
                <div className="min-w-0 flex-1">
                  <Link className="explore-link font-semibold" to={buildReadOnlyPath(String(b.id))}>
                    {b.name}
                  </Link>
                  <div className="text-muted mt-1 flex flex-wrap gap-x-2 text-xs">
                    {!equipment && <span>{name(b.equipment_unique_name, b.equipment_name)}</span>}
                    <Owner entry={b} />
                    <span>{new Date(b.updated_at).toLocaleDateString()}</span>
                  </div>
                </div>
                <div className="text-accent text-right text-xs">
                  {b.incarnonEnabled && <div>Incarnon</div>}
                  {b.riven && <div>Riven</div>}
                </div>
                <div className="library-forma hidden sm:flex">
                  <FormaMetricChips usedFormaCost={b.forma} />
                </div>
                <span className="text-xs sm:hidden">{b.forma.total} Forma</span>
                {auth.status === 'authenticated' && (
                  <button
                    className="text-muted hover:text-accent aria-pressed:text-accent relative p-2"
                    aria-pressed={saved}
                    aria-label={saved ? t('favorites.remove') : t('favorites.add')}
                    disabled={favoriteBusy}
                    onClick={async () => {
                      setFavError('');
                      if (await toggleFavorite(String(b.id), saved))
                        setFavorites((prev) => ({ ...prev, [b.id]: !saved }));
                      else setFavError(t(saved ? 'favorites.removeFailed' : 'favorites.addFailed'));
                    }}
                  >
                    <MaterialSymbol name="favorite" filled={saved} />
                  </button>
                )}
              </div>
            );
          })
        )}
        {(page > 0 || hasNext) && (
          <div className="flex justify-center gap-3 p-3">
            {[-1, 1].map((delta) => (
              <button
                key={delta}
                className="btn btn-secondary"
                disabled={delta < 0 ? !page : !hasNext}
                onClick={() => {
                  const next = new URLSearchParams(params);
                  next.set('page', String(page + delta));
                  setParams(next);
                }}
              >
                {t(delta < 0 ? 'explore.prev' : 'explore.next')}
              </button>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
