import { MaterialSymbol } from '@dark-avian-labs/ui';
import { apiFetch } from '@dark-avian-labs/ui';
import { useLocale } from '@dark-avian-labs/ui';
import { useState, useRef, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';

import {
  buildLoadoutPath,
  buildReadOnlyPath,
  buildEquipmentBuildsListPath,
  buildNewPath,
  userBuildsPath,
} from '../../app/paths';
import { localizedName } from '../../utils/localizedText';

type EquipmentSearchResult = {
  kind: 'equipment';
  category: string;
  name: string;
  name_de?: string | null;
  unique_name: string;
  image_path?: string;
  equipment_type?: string;
};

type Match = { id: number; name: string };
type UserSearchResult = {
  kind: 'user';
  username: string;
  clerk_user_id: string;
};

function debounce<TArgs extends unknown[]>(
  fn: (...args: TArgs) => void,
  ms: number,
): ((...args: TArgs) => void) & { cancel: () => void } {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const debounced = (...args: TArgs) => {
    if (timer !== undefined) clearTimeout(timer);
    timer = setTimeout(() => fn(...args), ms);
  };
  debounced.cancel = () => {
    if (timer !== undefined) clearTimeout(timer);
    timer = undefined;
  };
  return debounced;
}

export function SearchBar() {
  const { t } = useTranslation();
  const locale = useLocale();
  const searchResultsId = 'armory-search-results';
  const [query, setQuery] = useState('');
  const [equipment, setEquipment] = useState<EquipmentSearchResult[]>([]);
  const [community, setCommunity] = useState<{ builds: Match[]; loadouts: Match[] }>({
    builds: [],
    loadouts: [],
  });
  const [users, setUsers] = useState<UserSearchResult[]>([]);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const wrapperRef = useRef<HTMLDivElement>(null);
  const abortControllerRef = useRef<AbortController | null>(null);
  const navigate = useNavigate();

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  const debouncedSearchRef = useRef(
    debounce(async (term: string) => {
      abortControllerRef.current?.abort();

      if (!term || term.length < 2) {
        setLoading(false);
        setEquipment([]);
        setUsers([]);
        setCommunity({ builds: [], loadouts: [] });
        setSearchError(null);
        setOpen(false);
        return;
      }

      const controller = new AbortController();
      abortControllerRef.current = controller;

      setLoading(true);
      setSearchError(null);
      try {
        const response = await apiFetch(
          `/api/search?q=${encodeURIComponent(term)}&limit=20&community=1`,
          {
            signal: controller.signal,
          },
        );
        if (!response.ok) throw Error(t('search.failed'));
        const body = (await response.json()) as {
          equipment?: EquipmentSearchResult[];
          users?: UserSearchResult[];
          builds?: Match[];
          loadouts?: Match[];
          items?: EquipmentSearchResult[];
        };
        if (controller.signal.aborted) return;
        const equip = Array.isArray(body.equipment)
          ? body.equipment.map((item) => ({ ...item, kind: 'equipment' as const }))
          : Array.isArray(body.items)
            ? body.items.map((item) => ({ ...item, kind: 'equipment' as const }))
            : [];
        const userRows = Array.isArray(body.users)
          ? body.users.map((u) => ({ ...u, kind: 'user' as const }))
          : [];
        setEquipment(equip);
        setUsers(userRows);
        setCommunity({ builds: body.builds ?? [], loadouts: body.loadouts ?? [] });
        setOpen(true);
      } catch (e) {
        if (controller.signal.aborted || (e instanceof DOMException && e.name === 'AbortError')) {
          return;
        }
        console.error('Search request failed', e);
        setSearchError(t('search.failed'));
        setEquipment([]);
        setUsers([]);
        setCommunity({ builds: [], loadouts: [] });
        setOpen(true);
      } finally {
        if (abortControllerRef.current === controller) {
          setLoading(false);
        }
      }
    }, 300),
  );

  useEffect(() => {
    return () => {
      debouncedSearchRef.current.cancel();
      abortControllerRef.current?.abort();
      abortControllerRef.current = null;
    };
  }, []);

  const closeSearch = () => {
    debouncedSearchRef.current.cancel();
    abortControllerRef.current?.abort();
    setLoading(false);
    setQuery('');
    setEquipment([]);
    setUsers([]);
    setCommunity({ builds: [], loadouts: [] });
    setSearchError(null);
    setOpen(false);
  };

  const handleNewBuild = (result: EquipmentSearchResult) => {
    if (!result.equipment_type) {
      setSearchError(t('search.noRoute', { name: result.name }));
      setOpen(true);
      return;
    }
    setSearchError(null);
    navigate(buildNewPath(result.equipment_type, result.unique_name));
    closeSearch();
  };

  const handleShowBuilds = (result: EquipmentSearchResult) => {
    if (!result.equipment_type) return;
    navigate(buildEquipmentBuildsListPath(result.equipment_type, result.unique_name, result.name));
    closeSearch();
  };

  const handleUserBuilds = (result: UserSearchResult) => {
    navigate(userBuildsPath(result.username));
    closeSearch();
  };

  const hasResults =
    equipment.length > 0 ||
    users.length > 0 ||
    community.builds.length > 0 ||
    community.loadouts.length > 0;

  return (
    <div ref={wrapperRef} className="relative">
      <div className="search-wrapper relative">
        <input
          id="armory-header-search"
          name="search"
          type="text"
          role="searchbox"
          enterKeyHint="search"
          autoComplete="off"
          className="search-box w-52"
          placeholder={t('common.searchPlaceholder')}
          aria-label={t('search.label')}
          aria-expanded={open}
          aria-controls={searchResultsId}
          aria-autocomplete="list"
          value={query}
          onKeyDown={(e) => {
            if (e.key === 'Escape') setOpen(false);
          }}
          onChange={(e) => {
            setQuery(e.target.value);
            debouncedSearchRef.current(e.target.value);
          }}
          onFocus={() => {
            if (hasResults) setOpen(true);
          }}
        />
        {query && (
          <button
            type="button"
            className="text-muted hover:text-foreground absolute top-1/2 right-2 flex -translate-y-1/2 items-center justify-center p-0.5"
            aria-label={t('search.clear')}
            onClick={closeSearch}
          >
            <MaterialSymbol name="close" style={{ fontSize: 20 }} />
          </button>
        )}
      </div>

      {open && (
        <div
          id={searchResultsId}
          role="region"
          aria-label={t('search.results')}
          className="search-results absolute top-full right-0 z-50 mt-1 w-96"
        >
          {loading ? (
            <div className="text-muted p-3 text-center text-sm">{t('search.searching')}</div>
          ) : searchError ? (
            <div className="text-muted p-3 text-center text-sm">{searchError}</div>
          ) : !hasResults ? (
            <div className="text-muted p-3 text-center text-sm">{t('search.noMatches')}</div>
          ) : (
            <div className="custom-scroll max-h-80 overflow-y-auto">
              {(['builds', 'loadouts'] as const).map(
                (kind) =>
                  community[kind].length > 0 && (
                    <div key={kind}>
                      <div className="bg-surface-modal text-muted sticky top-0 px-3 py-1.5 text-xs font-semibold">
                        {kind === 'builds' ? t('library.builds') : t('loadouts.title')}
                      </div>
                      {community[kind].map((row) => (
                        <button
                          type="button"
                          className="hover:bg-glass-hover block w-full truncate px-3 py-2 text-left text-sm"
                          key={row.id}
                          onClick={() => {
                            navigate(
                              (kind === 'builds' ? buildReadOnlyPath : buildLoadoutPath)(
                                String(row.id),
                              ),
                            );
                            closeSearch();
                          }}
                        >
                          {row.name}
                        </button>
                      ))}
                    </div>
                  ),
              )}
              {equipment.length > 0 ? (
                <div>
                  <div className="bg-surface-modal/95 text-muted/60 sticky top-0 px-3 py-1.5 text-[10px] font-semibold tracking-wider uppercase backdrop-blur">
                    {t('search.equipment')}
                  </div>
                  {equipment.map((item) => (
                    <div
                      key={item.unique_name}
                      className="border-glass-divider/50 border-b px-3 py-2 last:border-b-0"
                    >
                      <div className="text-foreground mb-1.5 flex items-center gap-[var(--gap-icon)] text-sm font-medium">
                        {item.image_path ? (
                          <img
                            src={`/images${item.image_path}`}
                            alt=""
                            className="rounded-ui-sm h-7 w-7 object-cover"
                            onError={(e) => {
                              (e.target as HTMLImageElement).style.display = 'none';
                            }}
                          />
                        ) : null}
                        <span className="truncate">{localizedName(item, locale)}</span>
                      </div>
                      <div className="flex flex-col gap-1 pl-9">
                        <button
                          type="button"
                          className="text-accent hover:bg-glass-hover rounded-ui-sm px-[var(--pad-menu-x)] py-[var(--pad-menu-y)] text-left text-xs"
                          onClick={() => handleNewBuild(item)}
                        >
                          {t('search.newBuild')} {localizedName(item, locale)}
                        </button>
                        <button
                          type="button"
                          className="text-muted hover:bg-glass-hover hover:text-foreground rounded-ui-sm px-[var(--pad-menu-x)] py-[var(--pad-menu-y)] text-left text-xs"
                          onClick={() => handleShowBuilds(item)}
                        >
                          {t('search.showBuilds')} {localizedName(item, locale)}
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              ) : null}
              {users.length > 0 ? (
                <div>
                  <div className="bg-surface-modal/95 text-muted/60 sticky top-0 px-3 py-1.5 text-[10px] font-semibold tracking-wider uppercase backdrop-blur">
                    {t('search.users')}
                  </div>
                  {users.map((user) => (
                    <div key={user.clerk_user_id} className="px-3 py-2">
                      <button
                        type="button"
                        className="text-accent hover:bg-glass-hover rounded-ui-sm w-full px-[var(--pad-menu-x)] py-[var(--pad-menu-y)] text-left text-xs"
                        onClick={() => handleUserBuilds(user)}
                      >
                        {t('search.showUserBuilds')} {user.username}
                      </button>
                    </div>
                  ))}
                </div>
              ) : null}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
