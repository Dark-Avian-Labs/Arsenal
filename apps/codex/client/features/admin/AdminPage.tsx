import { MaterialSymbol } from '@dark-avian-labs/ui';
import { apiFetch, i18n } from '@dark-avian-labs/ui';
import { useAuth } from '@dark-avian-labs/ui';
import {
  cycleTriFilter,
  matchesTriFilter,
  pruneTriFilter,
  triFilterState,
  type TriFilterMap,
} from '@dark-avian-labs/wor-assets/triFilter';
import type { TFunction } from 'i18next';
import { type ReactNode, useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { ARTIFACT_CLASSES, ELEMENTS, HERO_CLASSES } from '../../../server/games/epic7/constants';
import { FilterIconButton } from '../../components/ui/FilterIconButton';
import { epic7ClassLabel, epic7ElementLabel } from '../epic7/epic7Labels';

type BaseHero = {
  id: number;
  name: string;
  class: string;
  element: string;
  star_rating: number;
};
type BaseArtifact = {
  id: number;
  name: string;
  class: string;
  star_rating: number;
};

const ICON_MODULES = import.meta.glob('../../assets/games/epic7/*.png', {
  eager: true,
  import: 'default',
}) as Record<string, string>;
const ICONS: Record<string, string> = {};
for (const [path, src] of Object.entries(ICON_MODULES)) {
  const file = path.split('/').pop();
  if (!file) continue;
  ICONS[file.replace('.png', '')] = src;
}

type Translate = TFunction;

function renderStars(count: number, t: Translate): string | ReactNode {
  if (!count || count <= 0) return '-';
  const iconSrc = ICONS[`star${count}`];
  if (!iconSrc) return `${count}★`;
  return (
    <>
      {Array.from({ length: count }).map((_, index) => (
        <img
          key={`${count}-${index}`}
          src={iconSrc}
          alt={t('epic7.row.stars', { count })}
          title={t('epic7.row.stars', { count })}
        />
      ))}
    </>
  );
}

export function AdminPage() {
  const { t } = useTranslation();
  const { auth } = useAuth();
  const isAdmin = auth.status === 'authenticated' && auth.isAdmin;
  const [tab, setTab] = useState<'heroes' | 'artifacts'>('heroes');
  const [baseHeroes, setBaseHeroes] = useState<BaseHero[]>([]);
  const [baseArtifacts, setBaseArtifacts] = useState<BaseArtifact[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [classFilter, setClassFilter] = useState<TriFilterMap>({});
  const [elementFilter, setElementFilter] = useState<TriFilterMap>({});

  const [heroName, setHeroName] = useState('');
  const [heroClass, setHeroClass] = useState<string>(HERO_CLASSES[0]);
  const [heroElement, setHeroElement] = useState<string>(ELEMENTS[0]);
  const [heroStars, setHeroStars] = useState(5);

  const [artifactName, setArtifactName] = useState('');
  const [artifactClass, setArtifactClass] = useState<string>(ARTIFACT_CLASSES[0]);
  const [artifactStars, setArtifactStars] = useState(5);

  const loadBaseData = useCallback(async (): Promise<void> => {
    if (!isAdmin) return;
    setError(null);
    try {
      const [heroesRes, artifactsRes] = await Promise.all([
        apiFetch('/api/epic7/admin/base/heroes'),
        apiFetch('/api/epic7/admin/base/artifacts'),
      ]);
      if (!heroesRes.ok || !artifactsRes.ok) {
        throw new Error(i18n.t('epic7Admin.errors.loadBase'));
      }
      const heroesBody = (await heroesRes.json()) as { heroes?: BaseHero[] };
      const artifactsBody = (await artifactsRes.json()) as {
        artifacts?: BaseArtifact[];
      };
      setBaseHeroes(Array.isArray(heroesBody.heroes) ? heroesBody.heroes : []);
      setBaseArtifacts(Array.isArray(artifactsBody.artifacts) ? artifactsBody.artifacts : []);
    } catch {
      setError(i18n.t('epic7Admin.errors.loadBase'));
    }
  }, [isAdmin]);

  useEffect(() => {
    void loadBaseData();
  }, [loadBaseData]);

  const filteredHeroes = useMemo(
    () =>
      baseHeroes.filter((hero) => {
        const q = search.trim().toLowerCase();
        const matchesSearch = q.length === 0 || hero.name.toLowerCase().includes(q);
        const matchesClass = matchesTriFilter(hero.class, classFilter);
        const matchesElement = matchesTriFilter(hero.element, elementFilter);
        return matchesSearch && matchesClass && matchesElement;
      }),
    [baseHeroes, classFilter, elementFilter, search],
  );

  const filteredArtifacts = useMemo(
    () =>
      baseArtifacts.filter((artifact) => {
        const q = search.trim().toLowerCase();
        const matchesSearch = q.length === 0 || artifact.name.toLowerCase().includes(q);
        const matchesClass = matchesTriFilter(artifact.class, classFilter);
        return matchesSearch && matchesClass;
      }),
    [baseArtifacts, classFilter, search],
  );

  const setActiveTab = useCallback((nextTab: 'heroes' | 'artifacts') => {
    setTab(nextTab);
    if (nextTab === 'heroes') {
      setClassFilter((current) => pruneTriFilter(current, HERO_CLASSES));
      return;
    }

    setClassFilter((current) => pruneTriFilter(current, ARTIFACT_CLASSES));
    setElementFilter({});
  }, []);

  async function addHero(): Promise<void> {
    if (!heroName.trim()) return;
    try {
      const res = await apiFetch('/api/epic7/admin/base/heroes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: heroName.trim(),
          class: heroClass,
          element: heroElement,
          star_rating: heroStars,
        }),
      });
      const body = (await res.json().catch(() => null)) as {
        error?: string;
      } | null;
      if (!res.ok || body?.error) {
        throw new Error(body?.error || i18n.t('epic7Admin.errors.addHero'));
      }
      setHeroName('');
      await loadBaseData();
    } catch (err) {
      setError(err instanceof Error ? err.message : i18n.t('epic7Admin.errors.addHero'));
    }
  }

  async function addArtifact(): Promise<void> {
    if (!artifactName.trim()) return;
    try {
      const res = await apiFetch('/api/epic7/admin/base/artifacts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: artifactName.trim(),
          class: artifactClass,
          star_rating: artifactStars,
        }),
      });
      const body = (await res.json().catch(() => null)) as {
        error?: string;
      } | null;
      if (!res.ok || body?.error) {
        throw new Error(body?.error || i18n.t('epic7Admin.errors.addArtifact'));
      }
      setArtifactName('');
      await loadBaseData();
    } catch (err) {
      setError(err instanceof Error ? err.message : i18n.t('epic7Admin.errors.addArtifact'));
    }
  }

  async function deleteHero(heroId: number): Promise<void> {
    const confirmed = window.confirm(i18n.t('epic7Admin.confirmDeleteHero'));
    if (!confirmed) return;

    try {
      const res = await apiFetch(`/api/epic7/admin/base/heroes/${heroId}`, {
        method: 'DELETE',
      });
      const body = (await res.json().catch(() => null)) as {
        error?: string;
      } | null;
      if (!res.ok || body?.error) {
        throw new Error(body?.error || i18n.t('epic7Admin.errors.deleteHero'));
      }
      await loadBaseData();
    } catch {
      setError(i18n.t('epic7Admin.errors.deleteHero'));
    }
  }

  async function deleteArtifact(artifactId: number): Promise<void> {
    const confirmed = window.confirm(i18n.t('epic7Admin.confirmDeleteArtifact'));
    if (!confirmed) return;

    try {
      const res = await apiFetch(`/api/epic7/admin/base/artifacts/${artifactId}`, {
        method: 'DELETE',
      });
      const body = (await res.json().catch(() => null)) as {
        error?: string;
      } | null;
      if (!res.ok || body?.error) {
        throw new Error(body?.error || i18n.t('epic7Admin.errors.deleteArtifact'));
      }
      await loadBaseData();
    } catch {
      setError(i18n.t('epic7Admin.errors.deleteArtifact'));
    }
  }

  if (!isAdmin) {
    return (
      <section className="glass-shell p-6">
        <h1 className="mb-2 text-2xl font-semibold">{t('admin.title')}</h1>
        <p className="text-muted text-sm">{t('admin.accessRequired')}</p>
      </section>
    );
  }

  return (
    <section className="glass-shell space-y-4 p-6">
      <h1 className="text-2xl font-semibold">{t('epic7Admin.title')}</h1>
      {error ? (
        <p className="text-danger text-sm" role="alert">
          {error}
        </p>
      ) : null}
      <div className="tabs" role="tablist" aria-label={t('epic7Admin.tabsAria')}>
        <button
          type="button"
          className={`tab ${tab === 'heroes' ? 'active' : ''}`}
          role="tab"
          aria-selected={tab === 'heroes'}
          onClick={() => setActiveTab('heroes')}
        >
          {t('epic7.tabs.heroes')}
        </button>
        <button
          type="button"
          className={`tab ${tab === 'artifacts' ? 'active' : ''}`}
          role="tab"
          aria-selected={tab === 'artifacts'}
          onClick={() => setActiveTab('artifacts')}
        >
          {t('epic7.tabs.artifacts')}
        </button>
      </div>

      <div className="filter-bar">
        <div className="search-wrapper">
          <input
            id="codex-admin-base-search"
            name="search"
            type="text"
            role="searchbox"
            enterKeyHint="search"
            autoComplete="off"
            className="search-box"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            aria-label={t('epic7Admin.searchAria')}
            placeholder={t('search.placeholder')}
          />
          <button
            type="button"
            className={`search-clear ${search.length > 0 ? 'visible' : ''}`}
            aria-label={t('search.clear')}
            onClick={() => setSearch('')}
          >
            <MaterialSymbol name="close" style={{ fontSize: 18 }} />
          </button>
        </div>
        <div className="filter-group" role="group" aria-label={t('epic7Admin.filterByClass')}>
          <span className="filter-label">{t('epic7.filters.class')}</span>
          {(tab === 'heroes' ? HERO_CLASSES : ARTIFACT_CLASSES).map((value) => (
            <FilterIconButton
              key={value}
              state={triFilterState(classFilter, value)}
              label={t('epic7.filters.classLabel', { name: epic7ClassLabel(value, t) })}
              onClick={() => setClassFilter((previous) => cycleTriFilter(previous, value))}
            >
              <img className="invert-on-light" src={ICONS[value]} alt={epic7ClassLabel(value, t)} />
            </FilterIconButton>
          ))}
        </div>
        {tab === 'heroes' ? (
          <div className="filter-group" role="group" aria-label={t('epic7Admin.filterByElement')}>
            <span className="filter-label">{t('epic7.filters.element')}</span>
            {ELEMENTS.map((value) => (
              <FilterIconButton
                key={value}
                state={triFilterState(elementFilter, value)}
                label={t('epic7.filters.elementLabel', { name: epic7ElementLabel(value, t) })}
                onClick={() => setElementFilter((previous) => cycleTriFilter(previous, value))}
              >
                <img src={ICONS[value]} alt={epic7ElementLabel(value, t)} />
              </FilterIconButton>
            ))}
          </div>
        ) : null}
      </div>

      <div className="table-container">
        <div className="table-scroll">
          <table style={{ tableLayout: 'fixed' }}>
            {tab === 'heroes' ? (
              <colgroup>
                <col style={{ width: 'auto' }} />
                <col style={{ width: '150px' }} />
                <col style={{ width: '150px' }} />
                <col style={{ width: '200px' }} />
                <col style={{ width: '120px' }} />
              </colgroup>
            ) : (
              <colgroup>
                <col style={{ width: 'auto' }} />
                <col style={{ width: '150px' }} />
                <col style={{ width: '200px' }} />
                <col style={{ width: '120px' }} />
              </colgroup>
            )}
            <thead>
              {tab === 'heroes' ? (
                <tr>
                  <th>{t('epic7.table.name')}</th>
                  <th className="icon-cell text-center">{t('epic7.item.class')}</th>
                  <th className="icon-cell text-center">{t('epic7.item.element')}</th>
                  <th className="text-center">{t('epic7.table.stars')}</th>
                  <th className="text-center">{t('epic7.table.actions')}</th>
                </tr>
              ) : (
                <tr>
                  <th>{t('epic7.table.name')}</th>
                  <th className="icon-cell text-center">{t('epic7.item.class')}</th>
                  <th className="text-center">{t('epic7.table.stars')}</th>
                  <th className="text-center">{t('epic7.table.actions')}</th>
                </tr>
              )}
            </thead>
            <tbody>
              {tab === 'heroes' ? (
                filteredHeroes.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="status-cell text-center">
                      {t('epic7Admin.noHeroes')}
                    </td>
                  </tr>
                ) : (
                  filteredHeroes.map((hero) => (
                    <tr key={hero.id}>
                      <td className="item-name">{hero.name}</td>
                      <td className="icon-cell">
                        {ICONS[hero.class] ? (
                          <img
                            className="invert-on-light"
                            src={ICONS[hero.class]}
                            alt={epic7ClassLabel(hero.class, t)}
                            title={epic7ClassLabel(hero.class, t)}
                          />
                        ) : (
                          hero.class
                        )}
                      </td>
                      <td className="icon-cell">
                        {ICONS[hero.element] ? (
                          <img
                            src={ICONS[hero.element]}
                            alt={epic7ElementLabel(hero.element, t)}
                            title={epic7ElementLabel(hero.element, t)}
                          />
                        ) : (
                          hero.element
                        )}
                      </td>
                      <td className="stars-cell">{renderStars(hero.star_rating, t)}</td>
                      <td className="status-cell">
                        <button
                          type="button"
                          className="btn btn-danger btn-sm"
                          onClick={() => void deleteHero(hero.id)}
                          aria-label={t('epic7.row.delete', { name: hero.name })}
                        >
                          {t('common.delete')}
                        </button>
                      </td>
                    </tr>
                  ))
                )
              ) : filteredArtifacts.length === 0 ? (
                <tr>
                  <td colSpan={4} className="status-cell text-center">
                    {t('epic7Admin.noArtifacts')}
                  </td>
                </tr>
              ) : (
                filteredArtifacts.map((artifact) => (
                  <tr key={artifact.id}>
                    <td className="item-name">{artifact.name}</td>
                    <td className="icon-cell">
                      {ICONS[artifact.class] ? (
                        <img
                          className="invert-on-light"
                          src={ICONS[artifact.class]}
                          alt={epic7ClassLabel(artifact.class, t)}
                          title={epic7ClassLabel(artifact.class, t)}
                        />
                      ) : (
                        artifact.class
                      )}
                    </td>
                    <td className="stars-cell">{renderStars(artifact.star_rating, t)}</td>
                    <td className="status-cell">
                      <button
                        type="button"
                        className="btn btn-danger btn-sm"
                        onClick={() => void deleteArtifact(artifact.id)}
                        aria-label={t('epic7.row.delete', { name: artifact.name })}
                      >
                        {t('common.delete')}
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      <div className="space-y-2">
        <h2 className="text-base font-semibold">{t('epic7Admin.addRow')}</h2>
        <div className="filter-group admin-add-row-form">
          {tab === 'heroes' ? (
            <>
              <input
                id="codex-admin-new-hero-name"
                name="heroName"
                value={heroName}
                onChange={(event) => setHeroName(event.target.value)}
                placeholder={t('epic7Admin.newHeroName')}
                aria-label={t('epic7Admin.newHeroNameAria')}
              />
              <select
                id="codex-admin-new-hero-class"
                value={heroClass}
                onChange={(event) => setHeroClass(event.target.value)}
                aria-label={t('epic7Admin.newHeroClassAria')}
              >
                {HERO_CLASSES.map((value) => (
                  <option key={value} value={value}>
                    {value}
                  </option>
                ))}
              </select>
              <select
                id="codex-admin-new-hero-element"
                value={heroElement}
                onChange={(event) => setHeroElement(event.target.value)}
                aria-label={t('epic7Admin.newHeroElementAria')}
              >
                {ELEMENTS.map((value) => (
                  <option key={value} value={value}>
                    {value}
                  </option>
                ))}
              </select>
              <select
                id="codex-admin-new-hero-stars"
                value={heroStars}
                onChange={(event) => setHeroStars(Number(event.target.value))}
                aria-label={t('epic7Admin.newHeroStarsAria')}
              >
                {[3, 4, 5].map((value) => (
                  <option key={value} value={value}>
                    {value}
                  </option>
                ))}
              </select>
              <button type="button" className="btn btn-accent" onClick={() => void addHero()}>
                {t('epic7.addHero')}
              </button>
            </>
          ) : (
            <>
              <input
                id="codex-admin-new-artifact-name"
                name="artifactName"
                value={artifactName}
                onChange={(event) => setArtifactName(event.target.value)}
                placeholder={t('epic7Admin.newArtifactName')}
                aria-label={t('epic7Admin.newArtifactNameAria')}
              />
              <select
                id="codex-admin-new-artifact-class"
                value={artifactClass}
                onChange={(event) => setArtifactClass(event.target.value)}
                aria-label={t('epic7Admin.newArtifactClassAria')}
              >
                {ARTIFACT_CLASSES.map((value) => (
                  <option key={value} value={value}>
                    {value}
                  </option>
                ))}
              </select>
              <select
                id="codex-admin-new-artifact-stars"
                value={artifactStars}
                onChange={(event) => setArtifactStars(Number(event.target.value))}
                aria-label={t('epic7Admin.newArtifactStarsAria')}
              >
                {[3, 4, 5].map((value) => (
                  <option key={value} value={value}>
                    {value}
                  </option>
                ))}
              </select>
              <button type="button" className="btn btn-accent" onClick={() => void addArtifact()}>
                {t('epic7.addArtifact')}
              </button>
            </>
          )}
        </div>
      </div>
    </section>
  );
}
