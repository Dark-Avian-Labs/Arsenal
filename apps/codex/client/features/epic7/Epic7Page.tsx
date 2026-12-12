import { ConfirmModal, LoadErrorBanner, MaterialSymbol, Modal, Toast } from '@dark-avian-labs/ui';
import { apiFetch, i18n } from '@dark-avian-labs/ui';
import {
  cycleTriFilter,
  matchesTriFilter,
  triFilterState,
} from '@dark-avian-labs/wor-assets/triFilter';
import { useCallback, useEffect, useMemo, useRef } from 'react';
import { useTranslation } from 'react-i18next';

import {
  ARTIFACT_CLASSES,
  ARTIFACT_GAUGE_MAX as GAUGE_MAX,
  ELEMENTS,
  HERO_CLASSES,
  HERO_RATINGS,
} from '../../../server/games/epic7/constants';
import { CollectionSubheader } from '../../components/Layout/CollectionSubheader';
import { HeaderSearch } from '../../components/Layout/HeaderSearch';
import { useLayoutSlots } from '../../components/Layout/useLayoutSlots';
import { FilterIconButton } from '../../components/ui/FilterIconButton';
import { epic7ClassLabel, epic7ElementLabel } from './epic7Labels';
import {
  Epic7TableRow,
  ICONS,
  isHero,
  useEpic7Data,
  useEpic7Filters,
  useEpic7Modal,
  type Epic7Account,
  type Epic7Artifact,
  type Epic7Hero,
} from './epic7PageSupport';

export function Epic7Page() {
  const { t } = useTranslation();
  const { setHeaderCenter, setHeaderActions } = useLayoutSlots();
  const {
    accounts,
    currentAccountId,
    isAccountMenuOpen,
    setIsAccountMenuOpen,
    heroes,
    setHeroes,
    artifacts,
    setArtifacts,
    loading,
    loadError,
    operationError,
    setOperationError,
    beginUserActionRequest,
    loadAccountsAndData,
    reloadItems,
  } = useEpic7Data();
  const { tab, setTab, search, setSearch, activeFilters, setActiveFilters, editMode, setEditMode } =
    useEpic7Filters();
  const [modalState, dispatchModal] = useEpic7Modal();
  const accountMenuRef = useRef<HTMLDivElement | null>(null);

  const activeRows = useMemo(() => {
    if (tab === 'heroes') {
      return heroes.filter((row) => {
        if (!row.name.toLowerCase().includes(search.trim().toLowerCase())) {
          return false;
        }
        if (!matchesTriFilter(row.class, activeFilters.class)) {
          return false;
        }
        if (!matchesTriFilter(row.element, activeFilters.element)) {
          return false;
        }
        return true;
      });
    }
    return artifacts.filter((row) => {
      if (!row.name.toLowerCase().includes(search.trim().toLowerCase())) {
        return false;
      }
      if (!matchesTriFilter(row.class, activeFilters.class)) {
        return false;
      }
      return true;
    });
  }, [tab, heroes, artifacts, search, activeFilters]);

  const stats = useMemo(() => {
    const total = activeRows.length;
    if (tab === 'heroes') {
      const heroRows = activeRows as Epic7Hero[];
      const owned = heroRows.filter((hero) => hero.rating !== '-').length;
      const maxed = heroRows.filter((hero) => hero.rating === 'SSS').length;
      return { total, owned, maxed };
    }
    const artifactRows = activeRows as Epic7Artifact[];
    const owned = artifactRows.filter((artifact) => artifact.gauge_level > 0).length;
    const maxed = artifactRows.filter((artifact) => artifact.gauge_level === GAUGE_MAX).length;
    return { total, owned, maxed };
  }, [activeRows, tab]);
  const currentAccount = useMemo(
    () => accounts.find((account) => account.id === currentAccountId) ?? null,
    [accounts, currentAccountId],
  );

  const switchAccount = useCallback(
    async (accountId: number): Promise<void> => {
      if (currentAccountId === accountId) return;
      const signal = beginUserActionRequest();
      try {
        const response = await apiFetch('/api/epic7/accounts/switch', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ account_id: accountId }),
          signal,
        });
        const body = (await response.json().catch(() => null)) as {
          error?: string;
        } | null;
        if (!response.ok || body?.error) {
          throw new Error(body?.error || 'Failed to switch account');
        }
        await loadAccountsAndData(signal);
      } catch (error) {
        if (error instanceof DOMException && error.name === 'AbortError') {
          return;
        }
        setOperationError(i18n.t('epic7.errors.switchAccount'));
      }
    },
    [beginUserActionRequest, currentAccountId, loadAccountsAndData],
  );

  useEffect(() => {
    if (!isAccountMenuOpen) {
      return undefined;
    }

    const closeMenu = () => setIsAccountMenuOpen(false);
    const onPointerDown = (event: MouseEvent) => {
      if (
        accountMenuRef.current &&
        event.target instanceof Node &&
        !accountMenuRef.current.contains(event.target)
      ) {
        closeMenu();
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        closeMenu();
      }
    };

    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [isAccountMenuOpen]);

  const cycleHero = useCallback(
    async (hero: Epic7Hero): Promise<void> => {
      const index = HERO_RATINGS.indexOf(hero.rating);
      const rating = HERO_RATINGS[(index + 1 + HERO_RATINGS.length) % HERO_RATINGS.length];
      setHeroes((previous) =>
        previous.map((candidate) =>
          candidate.id === hero.id ? { ...candidate, rating } : candidate,
        ),
      );
      try {
        const response = await apiFetch(`/api/epic7/heroes/${hero.id}/rating`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ rating }),
        });
        const body = (await response.json().catch(() => null)) as {
          error?: string;
        } | null;
        if (!response.ok || body?.error) {
          throw new Error(body?.error || 'Failed to update hero');
        }
      } catch {
        setHeroes((previous) =>
          previous.map((candidate) =>
            candidate.id === hero.id ? { ...candidate, rating: hero.rating } : candidate,
          ),
        );
        setOperationError(i18n.t('epic7.errors.saveHeroRating'));
      }
    },
    [setHeroes, setOperationError],
  );

  const cycleArtifact = useCallback(
    async (artifact: Epic7Artifact): Promise<void> => {
      const gaugeLevel = (artifact.gauge_level + 1) % (GAUGE_MAX + 1);
      setArtifacts((previous) =>
        previous.map((candidate) =>
          candidate.id === artifact.id ? { ...candidate, gauge_level: gaugeLevel } : candidate,
        ),
      );
      try {
        const response = await apiFetch(`/api/epic7/artifacts/${artifact.id}/gauge`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ gauge_level: gaugeLevel }),
        });
        const body = (await response.json().catch(() => null)) as {
          error?: string;
        } | null;
        if (!response.ok || body?.error) {
          throw new Error(body?.error || 'Failed to update artifact');
        }
      } catch {
        setArtifacts((previous) =>
          previous.map((candidate) =>
            candidate.id === artifact.id
              ? { ...candidate, gauge_level: artifact.gauge_level }
              : candidate,
          ),
        );
        setOperationError(i18n.t('epic7.errors.saveArtifactGauge'));
      }
    },
    [setArtifacts, setOperationError],
  );

  async function addAccount(): Promise<void> {
    if (modalState.accountNameDraft.trim().length === 0) {
      setOperationError(i18n.t('epic7.errors.accountNameRequired'));
      return;
    }
    const signal = beginUserActionRequest();
    try {
      const response = await apiFetch('/api/epic7/accounts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          account_name: modalState.accountNameDraft.trim(),
        }),
        signal,
      });
      const body = (await response.json().catch(() => null)) as {
        error?: string;
      } | null;
      if (!response.ok || body?.error) {
        throw new Error(body?.error || 'Failed to add account');
      }
      dispatchModal({ type: 'CLOSE_ACCOUNT_MODAL' });
      await loadAccountsAndData(signal);
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') {
        return;
      }
      setOperationError(i18n.t('epic7.errors.createAccount'));
    }
  }

  async function renameAccount(accountId: number): Promise<void> {
    const nextName = modalState.accountEditDraft.trim();
    if (!nextName) {
      setOperationError(i18n.t('epic7.errors.accountNameRequired'));
      return;
    }
    const signal = beginUserActionRequest();
    try {
      const response = await apiFetch(`/api/epic7/accounts/${accountId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ account_name: nextName }),
        signal,
      });
      const body = (await response.json().catch(() => null)) as {
        error?: string;
      } | null;
      if (!response.ok || body?.error) {
        throw new Error(body?.error || 'Failed to rename account');
      }
      dispatchModal({ type: 'CANCEL_ACCOUNT_EDIT' });
      await loadAccountsAndData(signal);
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') {
        return;
      }
      setOperationError(i18n.t('epic7.errors.renameAccount'));
    }
  }

  async function deleteAccount(): Promise<void> {
    const deletingAccount = modalState.deletingAccount;
    if (!deletingAccount) {
      return;
    }
    const signal = beginUserActionRequest();
    try {
      const response = await apiFetch(`/api/epic7/accounts/${deletingAccount.id}`, {
        method: 'DELETE',
        signal,
      });
      const body = (await response.json().catch(() => null)) as {
        error?: string;
      } | null;
      if (!response.ok || body?.error) {
        throw new Error(body?.error || 'Failed to delete account');
      }
      dispatchModal({ type: 'CONFIRM_ACCOUNT_DELETE' });
      if (modalState.accountEditId === deletingAccount.id) {
        dispatchModal({ type: 'CANCEL_ACCOUNT_EDIT' });
      }
      await loadAccountsAndData(signal);
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') {
        return;
      }
      setOperationError(i18n.t('epic7.errors.deleteAccount'));
    }
  }

  function openDeleteAccountModal(account: Epic7Account): void {
    dispatchModal({
      type: 'START_ACCOUNT_DELETE',
      payload: { id: account.id, account_name: account.account_name },
    });
  }

  async function deleteItem(): Promise<void> {
    if (!modalState.deletingItem) return;
    const path = modalState.deletingItem.type === 'hero' ? 'heroes' : 'artifacts';
    const signal = beginUserActionRequest();
    try {
      const response = await apiFetch(`/api/epic7/${path}/${modalState.deletingItem.id}`, {
        method: 'DELETE',
        signal,
      });
      const payload = (await response.json().catch(() => null)) as {
        error?: string;
      } | null;
      if (!response.ok || payload?.error) {
        throw new Error(payload?.error || 'Failed to delete item');
      }
      dispatchModal({ type: 'CONFIRM_DELETE' });
      await reloadItems(path, signal);
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') {
        return;
      }
      setOperationError(i18n.t('epic7.errors.deleteItem'));
    }
  }

  const openAddItemModal = useCallback((): void => {
    dispatchModal({
      type: 'OPEN_ITEM_MODAL',
      payload: { itemType: tab },
    });
  }, [tab]);

  const openEditItemModal = useCallback((item: Epic7Hero | Epic7Artifact): void => {
    const itemType = 'rating' in item ? 'heroes' : 'artifacts';
    dispatchModal({
      type: 'START_EDIT',
      payload: {
        itemType,
        id: item.id,
        draft: {
          name: item.name,
          class: item.class || (itemType === 'heroes' ? HERO_CLASSES[0] : ARTIFACT_CLASSES[0]),
          element: 'rating' in item ? item.element || ELEMENTS[0] : ELEMENTS[0],
          stars: item.star_rating || 5,
        },
      },
    });
  }, []);

  const openDeleteItemModal = useCallback((item: Epic7Hero | Epic7Artifact): void => {
    dispatchModal({
      type: 'START_DELETE',
      payload: {
        id: item.id,
        type: isHero(item) ? 'hero' : 'artifact',
        name: item.name,
      },
    });
  }, []);

  async function saveItem(): Promise<void> {
    if (modalState.draft.name.trim().length === 0) {
      setOperationError(i18n.t('epic7.errors.nameRequired'));
      return;
    }
    const isHeroItem = modalState.modalItemType === 'heroes';
    const isEdit = modalState.editingId !== null;
    const path = isHeroItem ? 'heroes' : 'artifacts';
    const url = isEdit
      ? `/api/epic7/${path}/${modalState.editingId}/details`
      : `/api/epic7/${path}`;
    const method = isEdit ? 'PATCH' : 'POST';
    const body = isHeroItem
      ? {
          name: modalState.draft.name.trim(),
          class: modalState.draft.class,
          element: modalState.draft.element,
          star_rating: modalState.draft.stars,
        }
      : {
          name: modalState.draft.name.trim(),
          class: modalState.draft.class,
          star_rating: modalState.draft.stars,
        };
    const signal = beginUserActionRequest();
    try {
      const response = await apiFetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        signal,
      });
      const payload = (await response.json().catch(() => null)) as {
        error?: string;
      } | null;
      if (!response.ok || payload?.error) {
        throw new Error(payload?.error || 'Failed to save item');
      }
      dispatchModal({ type: 'CLOSE_ITEM_MODAL' });
      await reloadItems(path, signal);
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') {
        return;
      }
      setOperationError(i18n.t('epic7.errors.saveItem'));
    }
  }

  useEffect(() => {
    setHeaderCenter(
      <HeaderSearch
        inputId="codex-epic7-header-search"
        ariaLabel={t('epic7.searchAria')}
        value=""
        onChange={setSearch}
      />,
    );
    return () => {
      setHeaderCenter(null);
    };
  }, [setHeaderCenter, setSearch]);

  useEffect(() => {
    setHeaderActions(
      <div className="flex items-center gap-2">
        <div className="account-selector" ref={accountMenuRef}>
          <button
            id="epic7-account-select"
            type="button"
            className="account-btn"
            aria-label={t('epic7.accountSelectAria')}
            aria-haspopup="listbox"
            aria-expanded={isAccountMenuOpen}
            aria-controls="epic7-account-listbox"
            onClick={() => setIsAccountMenuOpen((previous) => !previous)}
          >
            {currentAccount?.account_name ?? t('epic7.noAccount')}
          </button>
          <div
            id="epic7-account-listbox"
            className={`account-dropdown ${isAccountMenuOpen ? 'show' : ''}`}
            role="listbox"
            aria-label={t('epic7.accountsListAria')}
          >
            {accounts.length === 0 ? (
              <div className="account-dropdown-item muted" role="option">
                {t('epic7.noAccount')}
              </div>
            ) : (
              accounts.map((account) => {
                const isActive = account.id === currentAccountId;
                return (
                  <button
                    key={account.id}
                    type="button"
                    role="option"
                    aria-selected={isActive}
                    className={`account-dropdown-item ${isActive ? 'active' : ''}`}
                    onClick={() => {
                      setIsAccountMenuOpen(false);
                      if (!isActive) {
                        void switchAccount(account.id);
                      }
                    }}
                  >
                    {isActive ? (
                      <MaterialSymbol name="arrow_left_alt" style={{ fontSize: 18 }} />
                    ) : null}
                    <span>{account.account_name}</span>
                  </button>
                );
              })
            )}
          </div>
        </div>
        <button
          type="button"
          className={`header-link ${editMode ? 'active' : ''}`}
          onClick={() => setEditMode((previous) => !previous)}
        >
          {editMode ? t('epic7.doneEditing') : t('epic7.editMode')}
        </button>
        {editMode ? (
          <button type="button" className="header-link" onClick={openAddItemModal}>
            {tab === 'heroes' ? t('epic7.addHero') : t('epic7.addArtifact')}
          </button>
        ) : null}
        <button
          type="button"
          className="header-link"
          onClick={() => dispatchModal({ type: 'OPEN_ACCOUNT_MODAL' })}
        >
          {t('epic7.gameAccounts')}
        </button>
      </div>,
    );
    return () => {
      setHeaderActions(null);
    };
  }, [
    accounts,
    currentAccountId,
    currentAccount,
    editMode,
    isAccountMenuOpen,
    openAddItemModal,
    setHeaderActions,
    switchAccount,
    tab,
    t,
  ]);

  if (loading) {
    return (
      <div className="loading" role="status" aria-live="polite">
        {t('epic7.loading')}
      </div>
    );
  }
  if (loadError) {
    return (
      <div className="space-y-3">
        <LoadErrorBanner message={loadError} onRetry={() => void loadAccountsAndData()} />
      </div>
    );
  }

  return (
    <section className="collection-view">
      <Toast message={operationError} tone="error" onDismiss={() => setOperationError(null)} />
      <CollectionSubheader>
        <div className="tabs" role="tablist" aria-label={t('epic7.tabsAria')}>
          <button
            id="epic7-tab-heroes"
            type="button"
            className={`tab ${tab === 'heroes' ? 'active' : ''}`}
            role="tab"
            aria-selected={tab === 'heroes'}
            aria-controls="epic7-panel"
            onClick={() => setTab('heroes')}
          >
            {t('epic7.tabs.heroes')}
          </button>
          <button
            id="epic7-tab-artifacts"
            type="button"
            className={`tab ${tab === 'artifacts' ? 'active' : ''}`}
            role="tab"
            aria-selected={tab === 'artifacts'}
            aria-controls="epic7-panel"
            onClick={() => setTab('artifacts')}
          >
            {t('epic7.tabs.artifacts')}
          </button>
        </div>
        <div className="filter-bar" id="filter-bar">
          {tab === 'heroes' ? (
            <>
              <div className="filter-group">
                <span className="filter-label">{t('epic7.filters.class')}</span>
                {HERO_CLASSES.map((classKey) => (
                  <FilterIconButton
                    key={classKey}
                    state={triFilterState(activeFilters.class, classKey)}
                    label={t('epic7.filters.classLabel', { name: epic7ClassLabel(classKey, t) })}
                    onClick={() =>
                      setActiveFilters((previous) => ({
                        ...previous,
                        class: cycleTriFilter(previous.class, classKey),
                      }))
                    }
                  >
                    <img
                      className="invert-on-light"
                      src={ICONS[classKey]}
                      alt={epic7ClassLabel(classKey, t)}
                    />
                  </FilterIconButton>
                ))}
              </div>
              <div className="filter-group">
                <span className="filter-label">{t('epic7.filters.element')}</span>
                {ELEMENTS.map((elementKey) => (
                  <FilterIconButton
                    key={elementKey}
                    state={triFilterState(activeFilters.element, elementKey)}
                    label={t('epic7.filters.elementLabel', {
                      name: epic7ElementLabel(elementKey, t),
                    })}
                    onClick={() =>
                      setActiveFilters((previous) => ({
                        ...previous,
                        element: cycleTriFilter(previous.element, elementKey),
                      }))
                    }
                  >
                    <img src={ICONS[elementKey]} alt={epic7ElementLabel(elementKey, t)} />
                  </FilterIconButton>
                ))}
              </div>
            </>
          ) : (
            <div className="filter-group">
              <span className="filter-label">{t('epic7.filters.class')}</span>
              {ARTIFACT_CLASSES.map((classKey) => (
                <FilterIconButton
                  key={classKey}
                  state={triFilterState(activeFilters.class, classKey)}
                  label={t('epic7.filters.classLabel', { name: epic7ClassLabel(classKey, t) })}
                  onClick={() =>
                    setActiveFilters((previous) => ({
                      ...previous,
                      class: cycleTriFilter(previous.class, classKey),
                    }))
                  }
                >
                  <img
                    className="invert-on-light"
                    src={ICONS[classKey]}
                    alt={epic7ClassLabel(classKey, t)}
                  />
                </FilterIconButton>
              ))}
            </div>
          )}
        </div>
        <div className="stats-bar">
          <div className="stat">
            <span>{t('epic7.stats.total')}</span>
            <span className="stat-value">{stats.total}</span>
          </div>
          <div className="stat">
            <span>{t('epic7.stats.upgraded')}</span>
            <span className="stat-value stat-owned">{stats.owned}</span>
          </div>
          <div className="stat">
            <span>{tab === 'heroes' ? t('epic7.stats.sss') : t('epic7.stats.maxLevel')}</span>
            <span className="stat-value stat-maxed">{stats.maxed}</span>
          </div>
        </div>
      </CollectionSubheader>
      <div
        id="epic7-panel"
        role="tabpanel"
        aria-labelledby={tab === 'heroes' ? 'epic7-tab-heroes' : 'epic7-tab-artifacts'}
      >
        <div className="table-container">
          <div className="table-scroll">
            <table className="epic7-table" style={{ tableLayout: 'fixed' }}>
              {tab === 'heroes' ? (
                <colgroup>
                  <col style={{ width: 'auto' }} />
                  <col style={{ width: '200px' }} />
                  <col style={{ width: '150px' }} />
                  {editMode ? <col style={{ width: '120px' }} /> : null}
                </colgroup>
              ) : (
                <colgroup>
                  <col style={{ width: 'auto' }} />
                  <col style={{ width: '200px' }} />
                  <col style={{ width: '150px' }} />
                  {editMode ? <col style={{ width: '120px' }} /> : null}
                </colgroup>
              )}
              <thead>
                {tab === 'heroes' ? (
                  <tr>
                    <th>{t('epic7.table.name')}</th>
                    <th className="text-center">{t('epic7.table.stars')}</th>
                    <th className="text-center">{t('epic7.table.imprint')}</th>
                    {editMode ? <th className="text-center">{t('epic7.table.actions')}</th> : null}
                  </tr>
                ) : (
                  <tr>
                    <th>{t('epic7.table.name')}</th>
                    <th className="text-center">{t('epic7.table.stars')}</th>
                    <th className="text-center">{t('epic7.table.limitBreak')}</th>
                    {editMode ? <th className="text-center">{t('epic7.table.actions')}</th> : null}
                  </tr>
                )}
              </thead>
              <tbody>
                {activeRows.map((row) => (
                  <Epic7TableRow
                    key={row.id}
                    row={row}
                    editMode={editMode}
                    onCycleHero={cycleHero}
                    onCycleArtifact={cycleArtifact}
                    onEditItem={openEditItemModal}
                    onDeleteItem={openDeleteItemModal}
                  />
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      <Modal
        open={modalState.isAccountModalOpen}
        onClose={() => dispatchModal({ type: 'CLOSE_ACCOUNT_MODAL' })}
        className="glass-modal-surface max-w-lg p-6"
        ariaLabelledBy="epic7-account-modal-title"
      >
        <h2 id="epic7-account-modal-title" className="mb-4 text-lg font-semibold">
          {t('epic7.accounts.title')}
        </h2>
        <div className="account-manager-list">
          {accounts.length === 0 ? (
            <p className="text-muted text-sm">{t('epic7.accounts.none')}</p>
          ) : (
            accounts.map((account) => {
              const isEditing = modalState.accountEditId === account.id;
              const isActive = currentAccountId === account.id;
              return (
                <div key={account.id} className="account-manager-row">
                  {isEditing ? (
                    <input
                      id={`codex-epic7-account-edit-${account.id}`}
                      value={modalState.accountEditDraft}
                      onChange={(event) =>
                        dispatchModal({
                          type: 'SET_ACCOUNT_EDIT_NAME',
                          payload: event.target.value,
                        })
                      }
                      aria-label={t('epic7.accounts.editNameFor', { name: account.account_name })}
                    />
                  ) : (
                    <div className="account-manager-name">
                      <span>{account.account_name}</span>
                      {isActive ? (
                        <span className="account-manager-active">{t('epic7.accounts.active')}</span>
                      ) : null}
                    </div>
                  )}
                  <div className="account-manager-actions">
                    {!isEditing && !isActive ? (
                      <button
                        type="button"
                        className="btn btn-secondary"
                        onClick={() => {
                          void switchAccount(account.id);
                        }}
                      >
                        {t('epic7.accounts.use')}
                      </button>
                    ) : null}
                    {isEditing ? (
                      <>
                        <button
                          type="button"
                          className="btn btn-accent"
                          onClick={() => {
                            void renameAccount(account.id);
                          }}
                        >
                          {t('common.save')}
                        </button>
                        <button
                          type="button"
                          className="btn btn-cancel"
                          onClick={() => dispatchModal({ type: 'CANCEL_ACCOUNT_EDIT' })}
                        >
                          {t('common.cancel')}
                        </button>
                      </>
                    ) : (
                      <>
                        <button
                          type="button"
                          className="btn btn-secondary"
                          onClick={() =>
                            dispatchModal({
                              type: 'START_ACCOUNT_EDIT',
                              payload: {
                                id: account.id,
                                name: account.account_name,
                              },
                            })
                          }
                        >
                          {t('common.edit')}
                        </button>
                        <button
                          type="button"
                          className="btn btn-danger"
                          onClick={() => {
                            openDeleteAccountModal(account);
                          }}
                        >
                          {t('common.delete')}
                        </button>
                      </>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
        <div className="form-group">
          <label htmlFor="epic7-account-name">{t('epic7.accounts.name')}</label>
          <input
            id="epic7-account-name"
            value={modalState.accountNameDraft}
            onChange={(event) =>
              dispatchModal({
                type: 'SET_ACCOUNT_NAME',
                payload: event.target.value,
              })
            }
          />
        </div>
        <div className="modal-actions">
          <button
            type="button"
            className="btn btn-cancel"
            onClick={() => dispatchModal({ type: 'CLOSE_ACCOUNT_MODAL' })}
          >
            {t('common.cancel')}
          </button>
          <button type="button" className="btn btn-accent" onClick={() => void addAccount()}>
            {t('epic7.accounts.add')}
          </button>
        </div>
      </Modal>

      <Modal
        open={modalState.isItemModalOpen}
        onClose={() => dispatchModal({ type: 'CLOSE_ITEM_MODAL' })}
        className="glass-modal-surface max-w-lg p-6"
        ariaLabelledBy="epic7-item-modal-title"
      >
        <h2 id="epic7-item-modal-title" className="mb-4 text-lg font-semibold">
          {modalState.editingId === null
            ? modalState.modalItemType === 'heroes'
              ? t('epic7.addHero')
              : t('epic7.addArtifact')
            : modalState.modalItemType === 'heroes'
              ? t('epic7.editHero')
              : t('epic7.editArtifact')}
        </h2>
        <div className="form-group">
          <label htmlFor="epic7-item-name">{t('epic7.item.name')}</label>
          <input
            id="epic7-item-name"
            value={modalState.draft.name}
            onChange={(event) =>
              dispatchModal({
                type: 'SET_DRAFT_FIELD',
                payload: { field: 'name', value: event.target.value },
              })
            }
          />
        </div>
        <div className="form-group">
          <label htmlFor="epic7-item-class">{t('epic7.item.class')}</label>
          <select
            id="epic7-item-class"
            value={modalState.draft.class}
            onChange={(event) =>
              dispatchModal({
                type: 'SET_DRAFT_FIELD',
                payload: { field: 'class', value: event.target.value },
              })
            }
          >
            {(modalState.modalItemType === 'heroes' ? HERO_CLASSES : ARTIFACT_CLASSES).map(
              (value) => (
                <option key={value} value={value}>
                  {epic7ClassLabel(value, t)}
                </option>
              ),
            )}
          </select>
        </div>
        {modalState.modalItemType === 'heroes' ? (
          <div className="form-group">
            <label htmlFor="epic7-item-element">{t('epic7.item.element')}</label>
            <select
              id="epic7-item-element"
              value={modalState.draft.element}
              onChange={(event) =>
                dispatchModal({
                  type: 'SET_DRAFT_FIELD',
                  payload: { field: 'element', value: event.target.value },
                })
              }
            >
              {ELEMENTS.map((value) => (
                <option key={value} value={value}>
                  {epic7ElementLabel(value, t)}
                </option>
              ))}
            </select>
          </div>
        ) : null}
        <div className="form-group">
          <label htmlFor="epic7-item-stars">{t('epic7.item.stars')}</label>
          <select
            id="epic7-item-stars"
            value={modalState.draft.stars}
            onChange={(event) =>
              dispatchModal({
                type: 'SET_DRAFT_FIELD',
                payload: { field: 'stars', value: Number(event.target.value) },
              })
            }
          >
            {[3, 4, 5].map((value) => (
              <option key={value} value={value}>
                {value}
              </option>
            ))}
          </select>
        </div>
        <div className="modal-actions">
          <button
            type="button"
            className="btn btn-cancel"
            onClick={() => dispatchModal({ type: 'CLOSE_ITEM_MODAL' })}
          >
            {t('common.cancel')}
          </button>
          <button type="button" className="btn btn-accent" onClick={() => void saveItem()}>
            {t('common.save')}
          </button>
        </div>
      </Modal>

      <ConfirmModal
        open={modalState.isAccountDeleteModalOpen}
        title={t('epic7.accounts.deleteTitle')}
        message={t('epic7.accounts.deleteMessage', {
          name: modalState.deletingAccount?.account_name || t('epic7.accounts.thisAccount'),
        })}
        confirmLabel={t('common.delete')}
        onConfirm={() => void deleteAccount()}
        onCancel={() => dispatchModal({ type: 'CANCEL_ACCOUNT_DELETE' })}
      />

      <ConfirmModal
        open={modalState.isDeleteModalOpen}
        title={
          modalState.deletingItem?.type === 'hero'
            ? t('epic7.item.deleteHero')
            : t('epic7.item.deleteArtifact')
        }
        message={t('epic7.item.deleteMessage', {
          name: modalState.deletingItem?.name || t('epic7.item.thisItem'),
        })}
        confirmLabel={t('common.delete')}
        onConfirm={() => void deleteItem()}
        onCancel={() => dispatchModal({ type: 'CANCEL_DELETE' })}
      />
    </section>
  );
}
