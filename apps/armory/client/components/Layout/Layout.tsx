import { useClerk, useUser } from '@clerk/react';
import {
  DalAppNav,
  LocaleSwitcher,
  MaterialSymbol,
  Menu,
  Modal,
  StaleClientUpdateBanner,
  UiStyleSelector,
  buildClerkProfileAppearance,
  isSentinelAdmin,
  useTheme,
} from '@dark-avian-labs/ui';
import { useAuth } from '@dark-avian-labs/ui';
import { API_UNAUTHORIZED_EVENT } from '@dark-avian-labs/ui';
import feathers from '@dark-avian-labs/ui/feathers.svg';
import {
  lazy,
  Suspense,
  useState,
  useCallback,
  useEffect,
  useRef,
  type KeyboardEvent as ReactKeyboardEvent,
} from 'react';
import { useTranslation } from 'react-i18next';
import { Link, NavLink, Outlet, useLocation, useNavigate, useSearchParams } from 'react-router';

import { APP_DISPLAY_NAME, APP_ID, APP_VERSION, LEGAL_PAGE_URL } from '../../app/config';
import { APP_PATHS, buildNewPath } from '../../app/paths';
import { ChunkErrorBoundary, RouteFallback } from '../../app/routes';
import { useCompare } from '../../context/CompareContext';
import { CompareBar } from '../Compare/CompareBar';
import { AtragraphModsToggle } from '../ui/AtragraphModsToggle';
import { LazySuspenseFallback } from '../ui/LazySuspenseFallback';
import { SearchBar } from './SearchBar';

const EquipmentGridModal = lazy(() =>
  import('./EquipmentGridModal').then((m) => ({ default: m.EquipmentGridModal })),
);

function PageOutlet() {
  return (
    <ChunkErrorBoundary>
      <Suspense fallback={<RouteFallback />}>
        <Outlet />
      </Suspense>
    </ChunkErrorBoundary>
  );
}

function isCompactModBuilderRoute(pathname: string): boolean {
  if (pathname.startsWith('/builder/new/')) return true;
  const parts = pathname.split('/').filter(Boolean);
  return (
    parts.length === 2 &&
    parts[0] === 'builder' &&
    parts[1] !== 'builds' &&
    parts[1] !== 'my-builds' &&
    parts[1] !== 'favorites' &&
    parts[1] !== 'new'
  );
}

function getNavLinkClass(isActive: boolean): string {
  return `header-link inline-flex items-center ${isActive ? 'active' : ''}`;
}

export function Layout() {
  const { t } = useTranslation();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const [showAddBuild, setShowAddBuild] = useState(false);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const [sessionNotice, setSessionNotice] = useState<string | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const menuButtonRef = useRef<HTMLButtonElement | null>(null);
  const prevUserMenuOpenRef = useRef(false);
  const userMenuId = 'armory-user-menu';
  const navigate = useNavigate();
  const { snapshots } = useCompare();
  const { mode, toggleMode } = useTheme();
  const { auth, refresh } = useAuth();
  const clerk = useClerk();
  const { isLoaded: clerkUserLoaded, user: clerkUser } = useUser();
  const showSentinel = clerkUserLoaded && isSentinelAdmin(clerkUser?.publicMetadata);
  const compareBarVisible = snapshots.length > 0;
  const isLoggedIn = auth.status === 'authenticated';
  const isAdmin = auth.status === 'authenticated' && auth.isAdmin;
  const compactModBuilderUi =
    searchParams.get('compact') === '1' && isCompactModBuilderRoute(location.pathname);

  const handleEquipmentSelect = useCallback(
    (equipmentType: string, uniqueName: string, _displayName?: string) => {
      setShowAddBuild(false);
      navigate(buildNewPath(equipmentType, uniqueName));
    },
    [navigate],
  );

  useEffect(() => {
    const handleUnauthorized = (): void => {
      setSessionNotice(t('session.expiredMessage'));
    };
    window.addEventListener(API_UNAUTHORIZED_EVENT, handleUnauthorized);
    return () => window.removeEventListener(API_UNAUTHORIZED_EVENT, handleUnauthorized);
  }, []);

  useEffect(() => {
    if (auth.status === 'authenticated') {
      setSessionNotice(null);
    }
  }, [auth.status]);

  useEffect(() => {
    if (!userMenuOpen) return undefined;
    const handlePointerDown = (event: MouseEvent) => {
      const target = event.target as Node;
      if (menuRef.current?.contains(target)) return;
      if (target instanceof Element && target.closest('.select-dropdown-menu')) return;
      setUserMenuOpen(false);
    };
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        if (document.querySelector('.select-dropdown-menu')) return;
        setUserMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [userMenuOpen]);

  useEffect(() => {
    const container = menuRef.current;
    if (!container) return;
    const items = container.querySelectorAll<HTMLElement>(
      '[role="menuitem"], [role="menuitemcheckbox"]',
    );
    if (userMenuOpen && items.length > 0) {
      items[0].focus();
    }
    if (prevUserMenuOpenRef.current && !userMenuOpen) {
      menuButtonRef.current?.focus();
    }
    prevUserMenuOpenRef.current = userMenuOpen;
  }, [userMenuOpen]);

  const handleUserMenuKeyDown = useCallback(
    (event: ReactKeyboardEvent) => {
      if (!userMenuOpen || !menuRef.current) return;
      const items = Array.from(
        menuRef.current.querySelectorAll<HTMLElement>(
          '[role="menuitem"], [role="menuitemcheckbox"]',
        ),
      );
      if (items.length === 0) return;
      const activeIndex = items.findIndex((item) => item === document.activeElement);
      const first = items[0];
      const last = items[items.length - 1];

      if (event.key === 'Escape') {
        event.preventDefault();
        setUserMenuOpen(false);
        return;
      }
      if (event.key === 'ArrowDown') {
        event.preventDefault();
        const next = activeIndex < 0 ? 0 : (activeIndex + 1) % items.length;
        items[next].focus();
      } else if (event.key === 'ArrowUp') {
        event.preventDefault();
        const next =
          activeIndex < 0 ? items.length - 1 : (activeIndex - 1 + items.length) % items.length;
        items[next].focus();
      } else if (event.key === 'Home') {
        event.preventDefault();
        first.focus();
      } else if (event.key === 'End') {
        event.preventDefault();
        last.focus();
      } else if (event.key === 'Tab') {
        event.preventDefault();
        if (event.shiftKey) {
          const next = activeIndex <= 0 ? items.length - 1 : activeIndex - 1;
          items[next].focus();
        } else {
          const next = activeIndex < 0 ? 0 : (activeIndex + 1) % items.length;
          items[next].focus();
        }
      }
    },
    [userMenuOpen],
  );

  if (compactModBuilderUi) {
    return (
      <div className="flex min-h-screen flex-col bg-[var(--color-bg-end)]">
        <a href="#main-content" className="skip-link">
          {t('layout.skipToContent')}
        </a>
        <main
          id="main-content"
          tabIndex={-1}
          className="relative z-10 mx-auto flex min-h-0 w-full flex-1 flex-col p-3"
        >
          {auth.status === 'error' ? (
            <div className="glass-panel mb-4 p-4" role="alert">
              <p className="text-sm">{t('session.verifyFailed')}</p>
              <button
                type="button"
                className="btn btn-secondary mt-3"
                onClick={() => void refresh()}
              >
                {t('common.retry')}
              </button>
            </div>
          ) : null}
          <PageOutlet />
        </main>
        <StaleClientUpdateBanner appVersion={APP_VERSION} />
        {sessionNotice ? (
          <SessionExpiredModal message={sessionNotice} onClose={() => setSessionNotice(null)} />
        ) : null}
      </div>
    );
  }

  return (
    <div className="flex min-h-screen flex-col">
      <a href="#main-content" className="skip-link">
        {t('layout.skipToContent')}
      </a>
      <DalAppNav currentAppId={APP_ID} showSentinel={showSentinel} />
      <header className="relative z-30 min-h-14 px-6">
        <div className="mx-auto grid min-h-14 w-full max-w-[2000px] grid-cols-[1fr_auto_1fr] items-center gap-4">
          <div className="flex w-fit max-w-full min-w-0 items-baseline gap-2 justify-self-start">
            <Link
              to={APP_PATHS.home}
              className="brand-lockup w-fit"
              onClick={(event) => {
                if (
                  event.metaKey ||
                  event.ctrlKey ||
                  event.shiftKey ||
                  event.altKey ||
                  event.button !== 0 ||
                  location.pathname !== APP_PATHS.home
                ) {
                  return;
                }
                event.preventDefault();
                window.location.reload();
              }}
            >
              <img src={feathers} alt={t('layout.brandAlt')} className="brand-lockup__icon" />
              <span className="brand-lockup__title">{APP_DISPLAY_NAME}</span>
            </Link>
            <span
              className="text-muted font-mono text-[11px] leading-none"
              title={t('layout.clientVersion', { version: APP_VERSION })}
            >
              v{APP_VERSION}
            </span>
          </div>

          <div className="justify-self-center">{isLoggedIn ? <SearchBar /> : null}</div>

          <div className="flex flex-wrap items-center justify-end gap-3">
            <nav className="flex flex-wrap gap-2">
              <NavLink
                to={APP_PATHS.buildsExplore}
                end
                className={({ isActive }) => getNavLinkClass(isActive)}
              >
                <MaterialSymbol name="stacks" style={{ fontSize: 20 }} />
                {t('nav.builds')}
              </NavLink>
              <NavLink
                to={APP_PATHS.myBuilds}
                className={({ isActive }) => getNavLinkClass(isActive)}
              >
                <MaterialSymbol name="bookmark_stacks" style={{ fontSize: 20 }} />
                {t('nav.myBuilds')}
              </NavLink>
              {isLoggedIn ? (
                <NavLink
                  to={APP_PATHS.favorites}
                  className={({ isActive }) => getNavLinkClass(isActive)}
                >
                  <MaterialSymbol name="favorite" style={{ fontSize: 20 }} />
                  {t('nav.favorites')}
                </NavLink>
              ) : null}
            </nav>
            <button
              className="btn btn-accent inline-flex items-center text-sm"
              type="button"
              onClick={() => setShowAddBuild(true)}
            >
              <MaterialSymbol name="note_stack_add" style={{ fontSize: 20 }} />
              {t('nav.addBuild')}
            </button>

            <button
              type="button"
              className="icon-toggle-btn"
              onClick={toggleMode}
              aria-label={`Switch to ${mode === 'dark' ? 'light' : 'dark'} mode`}
              title={`Switch to ${mode === 'dark' ? 'light' : 'dark'} mode`}
            >
              {mode === 'dark' ? (
                <MaterialSymbol name="light_mode" filled />
              ) : (
                <MaterialSymbol name="dark_mode" filled />
              )}
            </button>

            <div ref={menuRef} className="relative">
              <button
                type="button"
                className="icon-toggle-btn"
                ref={menuButtonRef}
                aria-haspopup="menu"
                aria-expanded={userMenuOpen}
                aria-controls={userMenuOpen ? userMenuId : undefined}
                aria-label={t('layout.userMenu')}
                onClick={() => setUserMenuOpen((prev) => !prev)}
                onKeyDown={(event) => {
                  if (event.key === 'ArrowDown' || event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault();
                    setUserMenuOpen(true);
                  }
                }}
              >
                <MaterialSymbol name="person" filled />
              </button>
              {userMenuOpen && (
                <Menu baseClass="user-menu">
                  <div
                    id={userMenuId}
                    role="menu"
                    aria-orientation="vertical"
                    onKeyDown={handleUserMenuKeyDown}
                  >
                    {isLoggedIn ? (
                      <>
                        <button
                          type="button"
                          className="user-menu-item text-left"
                          role="menuitem"
                          onClick={() => {
                            setUserMenuOpen(false);
                            clerk.openUserProfile({
                              appearance: buildClerkProfileAppearance(mode),
                            });
                          }}
                        >
                          {t('layout.profile')}
                        </button>
                        <div className="user-menu-divider" role="separator" />
                        <UiStyleSelector />
                        <LocaleSwitcher />
                        <a
                          href={LEGAL_PAGE_URL}
                          className="user-menu-item"
                          role="menuitem"
                          target={LEGAL_PAGE_URL.startsWith('http') ? '_blank' : undefined}
                          rel={LEGAL_PAGE_URL.startsWith('http') ? 'noreferrer' : undefined}
                        >
                          {t('layout.legal')}
                        </a>
                        <AtragraphModsToggle />
                        {isAdmin ? (
                          <Link
                            to={APP_PATHS.admin}
                            className="user-menu-item"
                            role="menuitem"
                            onClick={() => setUserMenuOpen(false)}
                          >
                            {t('layout.admin')}
                          </Link>
                        ) : null}
                        <button
                          type="button"
                          className="user-menu-item text-left"
                          role="menuitem"
                          onClick={() => {
                            setUserMenuOpen(false);
                            void clerk.signOut({ redirectUrl: APP_PATHS.home });
                          }}
                        >
                          {t('layout.signOut')}
                        </button>
                      </>
                    ) : (
                      <>
                        <Link
                          to={APP_PATHS.signIn}
                          className="user-menu-item"
                          role="menuitem"
                          onClick={() => setUserMenuOpen(false)}
                        >
                          {t('layout.signIn')}
                        </Link>
                        <div className="user-menu-divider" role="separator" />
                        <UiStyleSelector />
                        <LocaleSwitcher />
                        <a
                          href={LEGAL_PAGE_URL}
                          className="user-menu-item"
                          role="menuitem"
                          target={LEGAL_PAGE_URL.startsWith('http') ? '_blank' : undefined}
                          rel={LEGAL_PAGE_URL.startsWith('http') ? 'noreferrer' : undefined}
                        >
                          {t('layout.legal')}
                        </a>
                        <AtragraphModsToggle />
                      </>
                    )}
                  </div>
                </Menu>
              )}
            </div>
          </div>
        </div>
      </header>
      <main
        id="main-content"
        tabIndex={-1}
        className={`relative z-10 flex-1 px-6 ${compareBarVisible ? 'pb-24' : 'pb-6'}`}
      >
        {auth.status === 'error' ? (
          <div className="glass-panel mb-4 p-4" role="alert">
            <p className="text-sm">{t('session.verifyFailed')}</p>
            <button type="button" className="btn btn-secondary mt-3" onClick={() => void refresh()}>
              {t('common.retry')}
            </button>
          </div>
        ) : null}
        <PageOutlet />
      </main>

      <CompareBar />

      {showAddBuild ? (
        <Suspense fallback={<LazySuspenseFallback />}>
          <EquipmentGridModal
            onSelect={handleEquipmentSelect}
            onClose={() => setShowAddBuild(false)}
          />
        </Suspense>
      ) : null}
      <StaleClientUpdateBanner appVersion={APP_VERSION} />
      {sessionNotice ? (
        <SessionExpiredModal message={sessionNotice} onClose={() => setSessionNotice(null)} />
      ) : null}
    </div>
  );
}

function SessionExpiredModal({ message, onClose }: { message: string; onClose: () => void }) {
  const { t } = useTranslation();
  return (
    <Modal
      open
      onClose={onClose}
      ariaLabelledBy="armory-session-expired-title"
      className="glass-modal-surface max-w-md"
    >
      <div className="space-y-4">
        <h2 id="armory-session-expired-title" className="text-foreground text-lg font-semibold">
          {t('session.expiredTitle')}
        </h2>
        <p className="text-muted text-sm">{message}</p>
        <div className="modal-actions">
          <Link to={APP_PATHS.signIn} className="btn btn-accent text-sm" onClick={onClose}>
            {t('layout.signIn')}
          </Link>
          <button type="button" className="btn btn-cancel text-sm" onClick={onClose}>
            {t('common.dismiss')}
          </button>
        </div>
      </div>
    </Modal>
  );
}
