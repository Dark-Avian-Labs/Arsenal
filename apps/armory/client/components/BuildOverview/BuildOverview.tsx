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

import {
  APP_PATHS,
  userBuildsPath,
  buildLoadoutPath,
  buildEditPath,
  buildReadOnlyPath,
} from '../../app/paths';
import { useBuildFavorites } from '../../hooks/useBuildFavorites';
import { useBuildStorage } from '../../hooks/useBuildStorage';
import { useLoadoutStorage, type Loadout } from '../../hooks/useLoadoutStorage';
import { type StoredBuild } from '../../types/warframe';
import { readApiErrorMessage } from '../../utils/apiError';
import {
  loadoutRows,
  displaySlot,
  getBuildPickerCategory,
  getSlotTypeForBuild,
} from '../../utils/buildCatalogCategory';
import { getUsedFormaCost } from '../../utils/buildFormaCost';
import { enrichBuildFromCatalog } from '../../utils/enrichBuildFromCatalog';
import { isClerkUserId } from '../../utils/isClerkUserId';
import { loadEquipmentLookup, type EquipmentPolaritySource } from '../../utils/loadEquipmentLookup';
import { parseStoredBuildFromApi } from '../../utils/parseStoredBuildFromApi';
import { TAB_ORDER, TAB_LABELS } from '../BuildsCatalog/buildsCatalogUtils';
import { EquipmentThumb } from '../shared/EquipmentThumb';
import { FormaMetricChips } from '../shared/FormaMetricChips';
import { LoadoutCard } from '../shared/LoadoutCard';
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
  const [authors, setAuthors] = useState<Record<string, string>>({});
  const [favoriteError, setFavoriteError] = useState<string | null>(null);
  const [favoriteBuilds, setFavoriteBuilds] = useState<StoredBuild[]>([]);
  const [favoriteBuildsLoading, setFavoriteBuildsLoading] = useState(favoritesMode);
  const [userBuilds, setUserBuilds] = useState<StoredBuild[]>([]);
  const [userBuildsLoading, setUserBuildsLoading] = useState(viewingUserBuilds);
  const [userBuildsError, setUserBuildsError] = useState<string | null>(null);
  const [userLoadouts, setUserLoadouts] = useState<PublicLoadout[]>([]);
  const [ownerUsername, setOwnerUsername] = useState<string | null>(null);
  const builds = favoritesMode ? favoriteBuilds : viewingUserBuilds ? userBuilds : ownBuilds;
  const listError = favoritesMode
    ? favoriteError
    : viewingUserBuilds
      ? userBuildsError
      : ownDataEnabled
        ? ownError
        : null;
  const loading = favoritesMode
    ? favoriteBuildsLoading
    : viewingUserBuilds
      ? userBuildsLoading
      : ownLoading;
  const { removeFavorite, favoriteBusy } = useBuildFavorites();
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
    setFavoriteError(null);
    void (async () => {
      try {
        const res = await apiFetch('/api/builds/favorites');
        if (!res.ok) throw new Error(await readApiErrorMessage(res, t('builds.loadFailed')));
        const body = (await res.json()) as {
          builds?: Array<Record<string, unknown>>;
        };
        if (!alive) return;
        const rows = Array.isArray(body.builds) ? body.builds : [];
        setAuthors(
          Object.fromEntries(
            rows
              .filter((r) => !r.owner_deleted && typeof r.owner_username === 'string')
              .map((r) => [String(r.id), String(r.owner_username)]),
          ),
        );
        setFavoriteBuilds(
          rows
            .map((row) => parseStoredBuildFromApi(row))
            .filter((b): b is StoredBuild => b != null),
        );
      } catch (error) {
        if (alive)
          setFavoriteError(error instanceof Error ? error.message : t('builds.loadFailed'));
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
  const [visibility, setVisibility] = useState('');
  const [sort, setSort] = useState(favoritesMode ? 'saved' : 'recent');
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
    sort === 'saved'
      ? 0
      : sort === 'name'
        ? a.name.localeCompare(b.name)
        : Date.parse(b.updated_at) - Date.parse(a.updated_at);
  const visible = enrichedBuilds
    .filter(
      (b) =>
        (!visibility || b.visibility === visibility) &&
        (!category || getBuildPickerCategory(b, equipmentLookup) === category) &&
        matches([b.name, formatBuildEquipmentName(b), authors[b.id]].join(' ')),
    )
    .sort(compare);
  const visibleLists = lists
    .filter(
      (l) =>
        (!visibility || l.visibility === visibility) &&
        matches(
          [
            l.name,
            ...l.builds.flatMap((x) => [
              byId.get(x.build_id)?.equipment_name,
              byId.get(x.build_id)?.name,
            ]),
          ].join(' '),
        ),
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

  const handleUnfavorite = useCallback(
    async (build: StoredBuild) => {
      setActionError(null);
      const ok = await removeFavorite(build.id);
      if (ok) {
        setFavoriteBuilds((prev) => prev.filter((entry) => entry.id !== build.id));
      } else setActionError(t('favorites.removeFailed'));
    },
    [removeFavorite, t],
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
        {favoritesMode ? (
          <span className="text-sm">{t('explore.buildCount', { count: builds.length })}</span>
        ) : (
          <nav className="explore-switch">
            {[false, true].map((list) => (
              <button
                key={String(list)}
                aria-pressed={showLists === list}
                onClick={() => {
                  setParams(list ? { tab: 'loadouts' } : {});
                  setQuery('');
                  setVisibility('');
                }}
              >
                {list ? t('loadouts.title') : t('library.builds')}{' '}
                <span className="ml-1 opacity-70">{list ? lists.length : builds.length}</span>
              </button>
            ))}
          </nav>
        )}
      </header>
      <section className="glass-shell">
        {(!favoritesMode || builds.length > 0) && (
          <div className="flex flex-wrap items-center gap-2 p-4">
            <input
              type="search"
              className="form-input w-full min-w-0 md:flex-1"
              aria-label={t(favoritesMode ? 'library.savedSearch' : 'library.search')}
              placeholder={t(favoritesMode ? 'library.savedSearch' : 'library.search')}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            {!showLists && (
              <SelectDropdown
                className="w-44 max-w-full min-w-0 max-sm:grow max-sm:basis-[47%]"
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
            {ownDataEnabled && (
              <SelectDropdown
                className="w-40 max-w-full min-w-0 max-sm:grow max-sm:basis-[47%]"
                value={visibility}
                onChange={setVisibility}
                buttonAriaLabel={t('library.visibility')}
                options={[
                  { value: '', label: t('library.visibility') },
                  ...['public', 'unlisted', 'private'].map((value) => ({
                    value,
                    label: t('visibility.' + value),
                  })),
                ]}
              />
            )}
            <SelectDropdown
              className="w-40 max-w-full min-w-0 max-sm:grow max-sm:basis-[47%]"
              value={sort}
              options={[...(favoritesMode ? ['saved'] : []), 'recent', 'name'].map((value) => ({
                value,
                label: t('library.' + value),
              }))}
              onChange={setSort}
              buttonAriaLabel={t('library.sort')}
            />
            {showLists && ownDataEnabled && (
              <button
                className="btn btn-accent max-sm:w-full"
                onClick={() => setParams({ tab: 'loadouts', create: '1' })}
              >
                + {t('loadouts.new')}
              </button>
            )}
          </div>
        )}
        {!listError && !listsError && !(showLists ? visibleLists : visible).length && (
          <p className="text-muted p-10 text-center">
            {(showLists ? lists : builds).length ? (
              t('library.noMatch')
            ) : showLists ? (
              t('library.empty')
            ) : favoritesMode ? (
              <>
                {t('builds.noFavorites')}{' '}
                <Link
                  className="btn btn-accent mx-auto mt-4 flex w-fit"
                  to={APP_PATHS.buildsExplore}
                >
                  {t('nav.builds')}
                </Link>
              </>
            ) : viewingUserBuilds ? (
              t('builds.noPublic')
            ) : (
              t('builds.none')
            )}
          </p>
        )}
        {showLists ? (
          <div className="grid gap-3 px-4 pb-4 md:grid-cols-2 xl:grid-cols-3">
            {visibleLists.map((l) => {
              const members = loadoutRows(
                l.builds.flatMap((x) => {
                  const b = byId.get(x.build_id);
                  return b
                    ? [
                        {
                          ...b,
                          equipment_name: formatBuildEquipmentName(b),
                          slot_type: displaySlot(x.slot_type, b, equipmentLookup),
                        },
                      ]
                    : [];
                }),
              ).flat();
              return (
                <LoadoutCard
                  key={l.id}
                  name={l.name}
                  to={buildLoadoutPath(l.id) + (ownDataEnabled ? '/edit' : '')}
                  members={members}
                  meta={
                    <>
                      {t('visibility.' + l.visibility)} ·{' '}
                      {t('explore.buildCount', { count: l.builds.length })} ·{' '}
                      {new Date(l.updated_at).toLocaleDateString()}
                    </>
                  }
                >
                  {ownDataEnabled && (
                    <div className="mt-auto flex items-center justify-between pt-3">
                      <Link
                        className="text-accent relative text-sm hover:underline"
                        to={buildLoadoutPath(l.id)}
                      >
                        {t('library.preview')}
                      </Link>
                      <button
                        className="text-muted hover:text-danger relative p-2"
                        aria-label={t('loadouts.delete') + ' ' + l.name}
                        onClick={() =>
                          setPendingDelete({ kind: 'loadout', id: l.id, name: l.name })
                        }
                      >
                        <MaterialSymbol name="delete" />
                      </button>
                    </div>
                  )}
                </LoadoutCard>
              );
            })}
          </div>
        ) : (
          visible.map((b) => {
            const linked = usedBy(b.id);
            const forma = getUsedFormaCost(b, equipmentLookup);
            const author = authors[b.id];
            return (
              <div key={b.id} className="library-row relative">
                <EquipmentThumb build={b} />
                <div className="min-w-0 flex-1">
                  <Link
                    className="explore-link font-semibold"
                    to={ownDataEnabled ? buildEditPath(b.id) : buildReadOnlyPath(b.id)}
                  >
                    {b.name}
                  </Link>
                  <div className="text-muted mt-1 flex flex-wrap items-center gap-x-2 text-xs">
                    <span>{formatBuildEquipmentName(b)}</span>
                    {author && (
                      <Link className="hover:text-accent relative" to={userBuildsPath(author)}>
                        {t('builds.by')} {author}
                      </Link>
                    )}
                    {ownDataEnabled && (
                      <span className="sm:hidden">
                        {t('visibility.' + (b.visibility ?? 'private'))}
                      </span>
                    )}
                    <span className="sm:hidden">{forma.total} Forma</span>
                    {linked.map((l) => (
                      <Link
                        className="text-accent relative wrap-anywhere hover:underline"
                        key={l.id}
                        to={buildLoadoutPath(l.id) + (ownDataEnabled ? '/edit' : '')}
                      >
                        {l.name}
                      </Link>
                    ))}
                  </div>
                </div>
                <div className="library-forma hidden sm:flex">
                  <FormaMetricChips usedFormaCost={forma} />
                </div>
                <div className="text-muted hidden w-24 text-right text-xs sm:block">
                  {ownDataEnabled && <p>{t('visibility.' + (b.visibility ?? 'private'))}</p>}
                  {new Date(b.updated_at).toLocaleDateString()}
                </div>
                {ownDataEnabled && lists.length > 0 && (
                  <button
                    className="text-muted hover:text-accent relative flex items-center justify-center p-2"
                    title={linked.map((l) => l.name).join(', ') || t('loadouts.linkTo')}
                    aria-label={t('loadouts.linkTo')}
                    onClick={() => {
                      setActionError(null);
                      setLinkingBuild(b);
                    }}
                  >
                    <MaterialSymbol name="add_link" />
                  </button>
                )}
                {!viewingUserBuilds && (
                  <button
                    disabled={favoriteBusy}
                    className={
                      favoritesMode
                        ? 'text-accent relative p-2'
                        : 'text-muted hover:text-danger relative p-2'
                    }
                    aria-label={favoritesMode ? t('favorites.remove') : t('builds.delete')}
                    onClick={() =>
                      favoritesMode
                        ? void handleUnfavorite(b)
                        : setPendingDelete({ kind: 'build', id: b.id, name: b.name })
                    }
                  >
                    <MaterialSymbol name={favoritesMode ? 'favorite' : 'delete'} filled />
                  </button>
                )}
              </div>
            );
          })
        )}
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
