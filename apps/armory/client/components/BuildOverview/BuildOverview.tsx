import {
  ConfirmModal,
  LoadErrorBanner,
  MaterialSymbol,
  Modal,
  SelectDropdown,
} from '@dark-avian-labs/ui';
import { apiFetch } from '@dark-avian-labs/ui';
import { useState, useMemo, useCallback, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate, useSearchParams } from 'react-router';

import { buildLoadoutPath, buildEditPath, buildReadOnlyPath } from '../../app/paths';
import { useBuildFavorites } from '../../hooks/useBuildFavorites';
import { useBuildStorage } from '../../hooks/useBuildStorage';
import { useLoadoutStorage, type Loadout } from '../../hooks/useLoadoutStorage';
import { type StoredBuild } from '../../types/warframe';
import { readApiErrorMessage } from '../../utils/apiError';
import { getBuildPickerCategory, getSlotTypeForBuild } from '../../utils/buildCatalogCategory';
import { getUsedFormaCost } from '../../utils/buildFormaCost';
import { enrichBuildFromCatalog } from '../../utils/enrichBuildFromCatalog';
import { isClerkUserId } from '../../utils/isClerkUserId';
import { loadEquipmentLookup, type EquipmentPolaritySource } from '../../utils/loadEquipmentLookup';
import { parseStoredBuildFromApi } from '../../utils/parseStoredBuildFromApi';
import { TAB_ORDER, TAB_LABELS } from '../BuildsCatalog/buildsCatalogUtils';
import { EquipmentThumb } from '../shared/EquipmentThumb';
import { FormaMetricChips } from '../shared/FormaMetricChips';
import { FavoritesSkeleton, MyBuildsSkeleton, UserBuildsSkeleton } from '../ui/skeletons';

function formatBuildEquipmentName(build: StoredBuild): string {
  const baseName = build.equipment_name?.trim() || build.equipment_unique_name;
  if (build.incarnonEnabled === true) {
    return `${baseName} Incarnon`;
  }
  return baseName;
}

type PublicLoadout = Loadout;

type BuildOverviewProps = {
  ownerUserId?: string;
  ownerUserSlug?: string;
  favoritesMode?: boolean;
};

export function BuildOverview({
  ownerUserId,
  ownerUserSlug,
  favoritesMode = false,
}: BuildOverviewProps = {}) {
  const { t } = useTranslation();
  const slug = ownerUserSlug?.trim() ?? ownerUserId?.trim() ?? '';
  const viewingUserBuilds = !favoritesMode && slug.length > 0;
  const ownDataEnabled = !favoritesMode && !viewingUserBuilds;
  const {
    builds: ownBuilds,
    loading: ownLoading,
    error: ownError,
    deleteBuild,
  } = useBuildStorage({ enabled: ownDataEnabled });
  const [favoriteBuilds, setFavoriteBuilds] = useState<StoredBuild[]>([]);
  const [favoriteBuildsLoading, setFavoriteBuildsLoading] = useState(favoritesMode);
  const [userBuilds, setUserBuilds] = useState<StoredBuild[]>([]);
  const [userBuildsLoading, setUserBuildsLoading] = useState(viewingUserBuilds);
  const [userBuildsError, setUserBuildsError] = useState<string | null>(null);
  const [userLoadouts, setUserLoadouts] = useState<PublicLoadout[]>([]);
  const [ownerUsername, setOwnerUsername] = useState<string | null>(null);
  const builds = favoritesMode ? favoriteBuilds : viewingUserBuilds ? userBuilds : ownBuilds;
  const listError = viewingUserBuilds ? userBuildsError : ownDataEnabled ? ownError : null;
  const loading = favoritesMode
    ? favoriteBuildsLoading
    : viewingUserBuilds
      ? userBuildsLoading
      : ownLoading;
  const { removeFavorite } = useBuildFavorites();
  const {
    loadouts,
    createLoadout,
    deleteLoadout,
    linkBuild,
    loading: loadingLists,
    error: listsError,
  } = useLoadoutStorage({ enabled: ownDataEnabled });
  const navigate = useNavigate();

  useEffect(() => {
    if (!favoritesMode) return undefined;
    let alive = true;
    setFavoriteBuildsLoading(true);
    void (async () => {
      try {
        const res = await apiFetch('/api/builds/favorites');
        if (!res.ok) {
          if (alive) setFavoriteBuilds([]);
          return;
        }
        const body = (await res.json()) as {
          builds?: Array<Record<string, unknown>>;
        };
        if (!alive) return;
        const rows = Array.isArray(body.builds) ? body.builds : [];
        setFavoriteBuilds(
          rows
            .map((row) => parseStoredBuildFromApi(row))
            .filter((b): b is StoredBuild => b != null),
        );
      } catch {
        if (alive) setFavoriteBuilds([]);
      } finally {
        if (alive) setFavoriteBuildsLoading(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, [favoritesMode]);

  useEffect(() => {
    if (!viewingUserBuilds || !slug) return undefined;
    let alive = true;
    setUserBuildsLoading(true);
    setUserBuildsError(null);
    void (async () => {
      try {
        const isClerkId = isClerkUserId(slug);
        const url = isClerkId
          ? `/api/builds/by-user?${new URLSearchParams({ clerk_user_id: slug, limit: '500' }).toString()}`
          : `/api/users/${encodeURIComponent(slug)}/builds?limit=500`;
        const res = await apiFetch(url);
        if (!res.ok) {
          const message = await readApiErrorMessage(res, t('builds.loadFailed'));
          if (alive) {
            setUserBuilds([]);
            setUserLoadouts([]);
            setOwnerUsername(null);
            setUserBuildsError(message);
          }
          return;
        }
        const body = (await res.json()) as {
          builds?: Array<Record<string, unknown>>;
          owner_username?: string | null;
          loadouts?: Array<Record<string, unknown>>;
        };
        if (!alive) return;
        const rows = Array.isArray(body.builds) ? body.builds : [];
        setUserBuilds(
          rows
            .map((row) => parseStoredBuildFromApi(row))
            .filter((b): b is StoredBuild => b != null),
        );
        setOwnerUsername(typeof body.owner_username === 'string' ? body.owner_username : null);
        const loadoutRows = Array.isArray(body.loadouts) ? body.loadouts : [];
        setUserLoadouts(
          loadoutRows.map((row) => ({
            id: String(row.id ?? ''),
            name: typeof row.name === 'string' ? row.name : 'Loadout',
            builds: Array.isArray(row.builds)
              ? (row.builds as Array<Record<string, unknown>>).map((b) => ({
                  build_id: String(b.build_id ?? ''),
                  slot_type: String(b.slot_type ?? ''),
                }))
              : [],
            created_at: String(row.created_at ?? new Date().toISOString()),
            updated_at: String(row.updated_at ?? new Date().toISOString()),
            visibility: 'public',
          })) as PublicLoadout[],
        );
      } catch (error) {
        if (alive) {
          setUserBuilds([]);
          setUserLoadouts([]);
          setOwnerUsername(null);
          setUserBuildsError(error instanceof Error ? error.message : t('builds.loadFailed'));
        }
      } finally {
        if (alive) setUserBuildsLoading(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, [viewingUserBuilds, slug]);

  const [equipmentLookup, setEquipmentLookup] = useState<Record<string, EquipmentPolaritySource>>(
    {},
  );
  const [params, setParams] = useSearchParams();
  const lists = ownDataEnabled ? loadouts : userLoadouts;
  const showLists = !favoritesMode && params.get('tab') === 'loadouts';
  const showNewLoadout = ownDataEnabled && params.has('create');
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('');
  const [sort, setSort] = useState('recent');
  const [busy, setBusy] = useState(false);
  const closeCreate = () => setParams({ tab: 'loadouts' }, { replace: true });
  const [newLoadoutName, setNewLoadoutName] = useState('');
  const [actionError, setActionError] = useState<string | null>(null);
  const [pendingDelete, setPendingDelete] = useState<{
    kind: 'loadout' | 'build';
    id: string;
    name: string;
  } | null>(null);
  const [newLoadoutError, setNewLoadoutError] = useState<string | null>(null);
  const [linkingBuild, setLinkingBuild] = useState<StoredBuild | null>(null);
  useEffect(() => {
    let alive = true;

    void loadEquipmentLookup().then((nextLookup) => {
      if (alive) setEquipmentLookup(nextLookup);
    });

    return () => {
      alive = false;
    };
  }, []);

  const enrichedBuilds = useMemo(
    () => builds.map((b) => enrichBuildFromCatalog(b, equipmentLookup)),
    [builds, equipmentLookup],
  );

  const byId = new Map(enrichedBuilds.map((b) => [b.id, b]));
  const matches = (value: string) => value.toLowerCase().includes(query.trim().toLowerCase());
  const compare = (a: StoredBuild | Loadout, b: StoredBuild | Loadout) =>
    sort === 'name'
      ? a.name.localeCompare(b.name)
      : Date.parse(b.updated_at) - Date.parse(a.updated_at);
  const visible = enrichedBuilds
    .filter(
      (b) =>
        (!category || getBuildPickerCategory(b, equipmentLookup) === category) &&
        matches(b.name + ' ' + formatBuildEquipmentName(b)),
    )
    .sort(compare);
  const visibleLists = lists
    .filter((l) =>
      matches([l.name, ...l.builds.map((x) => byId.get(x.build_id)?.equipment_name)].join(' ')),
    )
    .sort(compare);
  const usedBy = (id: string) => lists.filter((l) => l.builds.some((x) => x.build_id === id));
  const handleCreateLoadout = async () => {
    const trimmedName = newLoadoutName.trim();
    if (!trimmedName || busy) return;
    setBusy(true);

    setNewLoadoutError(null);
    try {
      const created = await createLoadout(trimmedName);
      setNewLoadoutName('');
      navigate(buildLoadoutPath(created.id) + '/edit', { replace: true });
    } catch (error) {
      const message = error instanceof Error ? error.message : t('loadouts.createFailed');
      console.error('Failed to create loadout', error);
      setNewLoadoutError(message);
    } finally {
      setBusy(false);
    }
  };

  const handleLinkBuildToLoadout = async (loadoutId: string) => {
    if (!linkingBuild || busy) return;
    setBusy(true);
    setActionError(null);

    try {
      const slotType = getSlotTypeForBuild(linkingBuild, equipmentLookup);
      if (!slotType) {
        setActionError(t('loadouts.unsupportedType'));
        return;
      }
      await linkBuild(loadoutId, linkingBuild.id, slotType);
      setLinkingBuild(null);
    } catch (error) {
      const message = error instanceof Error ? error.message : t('loadouts.linkFailed');
      console.error('Failed to link build to loadout', error);
      setActionError(message);
    } finally {
      setBusy(false);
    }
  };

  const openBuild = useCallback(
    (buildId: string) => {
      navigate(
        viewingUserBuilds || favoritesMode ? buildReadOnlyPath(buildId) : buildEditPath(buildId),
      );
    },
    [navigate, viewingUserBuilds, favoritesMode],
  );

  const handleUnfavorite = useCallback(
    async (build: StoredBuild) => {
      const ok = await removeFavorite(build.id);
      if (ok) {
        setFavoriteBuilds((prev) => prev.filter((entry) => entry.id !== build.id));
      }
    },
    [removeFavorite],
  );

  if (loading || (ownDataEnabled && loadingLists)) {
    if (favoritesMode) return <FavoritesSkeleton label={t('builds.loading')} />;
    if (viewingUserBuilds) return <UserBuildsSkeleton label={t('builds.loading')} />;
    return <MyBuildsSkeleton label={t('builds.loading')} />;
  }

  return (
    <div className="mx-auto flex max-w-[1200px] flex-col gap-4">
      {listsError && <LoadErrorBanner message={listsError} />}
      {actionError && !linkingBuild ? <LoadErrorBanner message={actionError} /> : null}
      {listError ? <LoadErrorBanner message={listError} /> : null}
      <ConfirmModal
        open={pendingDelete !== null}
        title={pendingDelete?.kind === 'loadout' ? t('loadouts.delete') : t('builds.delete')}
        message={
          pendingDelete
            ? t('builds.deleteConfirm', { name: pendingDelete.name }) +
              (pendingDelete.kind === 'build' && usedBy(pendingDelete.id).length
                ? ' ' +
                  t('library.affects') +
                  ' ' +
                  usedBy(pendingDelete.id)
                    .map((l) => l.name)
                    .join(', ')
                : '')
            : t('builds.deleteItemConfirm')
        }
        confirmLabel={t('common.delete')}
        onCancel={() => setPendingDelete(null)}
        onConfirm={() => {
          const target = pendingDelete;
          setPendingDelete(null);
          if (!target) return;
          const run =
            target.kind === 'loadout'
              ? deleteLoadout(target.id)
              : Promise.resolve(deleteBuild(target.id));
          void run.catch((error: unknown) => {
            const message = error instanceof Error ? error.message : t('builds.deleteFailed');
            console.error('Failed to delete', error);
            setActionError(message);
          });
        }}
      />

      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="display-title text-3xl tracking-tight sm:text-4xl">
          {favoritesMode
            ? t('nav.favorites')
            : viewingUserBuilds
              ? ownerUsername
                ? t('builds.byUser', { ownerUsername })
                : t('builds.public')
              : t('nav.myBuilds')}
        </h1>
        {ownDataEnabled && (
          <button
            className="btn btn-accent bg-glass"
            onClick={() => setParams({ tab: 'loadouts', create: '1' })}
          >
            + {t('loadouts.new')}
          </button>
        )}
      </header>
      <section className="glass-shell">
        <div className="flex flex-wrap items-center gap-3 p-4">
          {!favoritesMode && (
            <div className="rounded-ui bg-glass-hover flex gap-1 p-1">
              {[false, true].map((list) => (
                <button
                  key={String(list)}
                  aria-pressed={showLists === list}
                  className="rounded-ui text-muted aria-pressed:bg-accent-weak aria-pressed:text-accent px-3 py-2 text-sm"
                  onClick={() => {
                    setParams(list ? { tab: 'loadouts' } : {});
                    setQuery('');
                  }}
                >
                  {list ? t('loadouts.title') : t('library.builds')}
                  <span className="ml-2 opacity-70">{list ? lists.length : builds.length}</span>
                </button>
              ))}
            </div>
          )}
          <input
            type="search"
            className="form-input min-w-0 flex-auto max-sm:w-full sm:flex-1"
            aria-label={t('library.search')}
            placeholder={t('library.search')}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          {!showLists && (
            <SelectDropdown
              className="w-44 max-w-full min-w-0 max-sm:flex-1"
              value={category}
              options={[
                { value: '', label: t('library.all') },
                ...TAB_ORDER.filter((key) =>
                  enrichedBuilds.some((b) => getBuildPickerCategory(b, equipmentLookup) === key),
                ).map((key) => ({ value: key, label: TAB_LABELS[key] })),
              ]}
              onChange={setCategory}
              buttonAriaLabel={t('library.all')}
            />
          )}
          <SelectDropdown
            className="w-36 max-sm:flex-1"
            value={sort}
            options={['recent', 'name'].map((value) => ({ value, label: t('library.' + value) }))}
            onChange={setSort}
            buttonAriaLabel={t('library.sort')}
          />
        </div>
        {!(showLists ? visibleLists : visible).length && (
          <p className="text-muted p-10 text-center">
            {query || (!showLists && category)
              ? t('library.noMatch')
              : showLists
                ? t('library.empty')
                : favoritesMode
                  ? t('builds.noFavorites')
                  : viewingUserBuilds
                    ? t('builds.noPublic')
                    : t('builds.none')}
          </p>
        )}
        {showLists
          ? visibleLists.map((l) => {
              const linked = l.builds
                .map((x) => byId.get(x.build_id))
                .filter((b): b is StoredBuild => !!b);
              return (
                <div className="library-row" key={l.id}>
                  <Link
                    className="flex min-w-0 flex-1 items-center gap-2 sm:gap-4"
                    to={buildLoadoutPath(l.id) + (ownDataEnabled ? '/edit' : '')}
                  >
                    <div className="flex w-12 shrink-0 -space-x-2 sm:w-44 max-sm:[&>*:not(:first-child)]:hidden">
                      {linked.slice(0, 4).map((b) => (
                        <EquipmentThumb key={b.id} build={b} />
                      ))}
                    </div>
                    <div className="min-w-0 flex-1">
                      <strong className="block truncate">{l.name}</strong>
                      <span className="text-muted block truncate text-sm">
                        {linked.map(formatBuildEquipmentName).join(' · ') || t('loadouts.noBuilds')}
                      </span>
                    </div>
                    <span className="text-muted text-xs">
                      {t('visibility.' + l.visibility)} · {l.builds.length}
                    </span>
                  </Link>
                  {ownDataEnabled && (
                    <button
                      className="text-muted hover:text-danger p-2"
                      aria-label={t('loadouts.delete')}
                      onClick={() => setPendingDelete({ kind: 'loadout', id: l.id, name: l.name })}
                    >
                      <MaterialSymbol name="close" />
                    </button>
                  )}
                </div>
              );
            })
          : visible.map((b) => {
              const linked = usedBy(b.id);
              return (
                <div key={b.id} className="library-row">
                  <button
                    className="flex min-w-0 flex-1 items-center gap-3 text-left"
                    onClick={() => openBuild(b.id)}
                  >
                    <EquipmentThumb build={b} />
                    <span className="min-w-0 flex-1">
                      <strong className="block truncate font-semibold">{b.name}</strong>
                      <span className="text-muted block truncate text-sm">
                        {formatBuildEquipmentName(b)} ·{' '}
                        {TAB_LABELS[getBuildPickerCategory(b, equipmentLookup)]}
                      </span>
                    </span>
                    <span className="library-forma hidden md:flex">
                      <FormaMetricChips usedFormaCost={getUsedFormaCost(b, equipmentLookup)} />
                    </span>
                    <span className="text-muted hidden w-28 text-right text-xs sm:block">
                      {t('visibility.' + (b.visibility ?? 'private'))}
                      <br />
                      {new Date(b.updated_at).toLocaleDateString()}
                    </span>
                  </button>
                  {ownDataEnabled && lists.length > 0 && (
                    <button
                      className="text-accent flex items-center justify-center gap-1 text-xs sm:w-24"
                      title={linked.map((l) => l.name).join(', ') || t('loadouts.linkTo')}
                      aria-label={t('loadouts.linkTo')}
                      onClick={() => {
                        setActionError(null);
                        setLinkingBuild(b);
                      }}
                    >
                      <MaterialSymbol name="add_link" />
                      {linked.length || '+'}
                    </button>
                  )}
                  {!viewingUserBuilds && (
                    <button
                      className="text-muted hover:text-danger p-2"
                      aria-label={favoritesMode ? t('favorites.remove') : t('builds.delete')}
                      onClick={() =>
                        favoritesMode
                          ? void handleUnfavorite(b)
                          : setPendingDelete({ kind: 'build', id: b.id, name: b.name })
                      }
                    >
                      <MaterialSymbol name={favoritesMode ? 'favorite' : 'close'} filled />
                    </button>
                  )}
                </div>
              );
            })}
      </section>
      {showNewLoadout && (
        <Modal
          open
          onClose={closeCreate}
          ariaLabelledBy="create-title"
          className="glass-modal-surface max-w-md p-6"
        >
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              void handleCreateLoadout();
            }}
          >
            <h2 id="create-title" className="text-xl">
              {t('loadouts.new')}
            </h2>
            <input
              autoFocus
              required
              className="form-input w-full"
              aria-label={t('loadouts.namePlaceholder')}
              placeholder={t('loadouts.namePlaceholder')}
              value={newLoadoutName}
              onChange={(e) => setNewLoadoutName(e.target.value)}
            />
            {newLoadoutError && <p role="alert">{newLoadoutError}</p>}
            <div className="flex justify-end gap-2">
              <button className="btn btn-secondary" type="button" onClick={closeCreate}>
                {t('common.cancel')}
              </button>
              <button disabled={busy || !newLoadoutName.trim()} className="btn btn-accent">
                {t('common.create')}
              </button>
            </div>
          </form>
        </Modal>
      )}
      {linkingBuild && (
        <Modal
          open
          onClose={() => {
            setActionError(null);
            setLinkingBuild(null);
          }}
          ariaLabelledBy="link-title"
          className="glass-modal-surface max-h-[85vh] max-w-lg overflow-auto p-5"
        >
          <h2 className="mb-2 text-xl" id="link-title">
            {linkingBuild.name}
          </h2>
          <p className="text-muted mb-4 text-sm">{t('library.linkHint')}</p>
          {actionError && <p role="alert">{actionError}</p>}
          {lists.map((l) => {
            const slot = getSlotTypeForBuild(linkingBuild, equipmentLookup);
            const current = l.builds.find((x) => x.slot_type === slot);
            return (
              <div key={l.id} className="library-row">
                <Link
                  className="hover:text-accent flex-1"
                  to={
                    buildLoadoutPath(l.id) +
                    '/edit?' +
                    new URLSearchParams({ slot: slot ?? 'warframe', candidate: linkingBuild.id })
                  }
                >
                  {l.name}
                </Link>
                {current ? (
                  <Link
                    className="text-accent text-sm"
                    to={
                      buildLoadoutPath(l.id) +
                      '/edit?' +
                      new URLSearchParams({ slot: slot ?? 'warframe', candidate: linkingBuild.id })
                    }
                  >
                    {current.build_id === linkingBuild.id
                      ? t('library.linked')
                      : t('library.occupied')}{' '}
                    ›
                  </Link>
                ) : (
                  <button
                    className="btn btn-secondary"
                    disabled={busy}
                    onClick={() => void handleLinkBuildToLoadout(l.id)}
                  >
                    {t('loadouts.linkBuild')}
                  </button>
                )}
              </div>
            );
          })}
          <button
            className="btn btn-secondary mt-4"
            onClick={() => {
              setActionError(null);
              setLinkingBuild(null);
            }}
          >
            {t('common.close')}
          </button>
        </Modal>
      )}
    </div>
  );
}
