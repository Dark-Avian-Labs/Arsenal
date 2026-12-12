import { useAuth, useClerk, useUser } from '@clerk/react';
import {
  ChunkErrorBoundary,
  DalAppNav,
  MaterialSymbol,
  Menu,
  StaleClientUpdateBanner,
  UiStyleSelector,
  buildClerkProfileAppearance,
  isSentinelAdmin,
  useRovingMenu,
  useAuth as useAppAuth,
  useTheme,
} from '@dark-avian-labs/ui';
import feathers from '@dark-avian-labs/ui/feathers.svg';
import { Suspense, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, Outlet, useLocation } from 'react-router';

import {
  APP_DISPLAY_NAME,
  APP_ID,
  APP_VERSION,
  CLERK_PUBLISHABLE_KEY,
  LEGAL_PAGE_URL,
} from '../../app/config';
import { APP_PATHS } from '../../app/paths';
import { LanguageSelector } from '../../components/ui/LanguageSelector';
import { bindLocaleOwner, syncLocaleFromServer } from '../../lib/locale';
import { PlanSwitcher } from './PlanSwitcher';

function LegalMenuItem() {
  const { t } = useTranslation();
  const external = LEGAL_PAGE_URL.startsWith('http');
  return (
    <a
      href={LEGAL_PAGE_URL}
      className="user-menu-item"
      role="menuitem"
      tabIndex={-1}
      target={external ? '_blank' : undefined}
      rel={external ? 'noreferrer' : undefined}
    >
      {t('app.legal')}
    </a>
  );
}

function ClerkDalAppNav() {
  const { isLoaded, user } = useUser();
  return (
    <DalAppNav
      currentAppId={APP_ID}
      showSentinel={isLoaded && isSentinelAdmin(user?.publicMetadata)}
    />
  );
}

function ClerkTokenBridge() {
  const { isLoaded, isSignedIn } = useAuth();

  useEffect(() => {
    if (!isLoaded) return;
    if (!isSignedIn) {
      bindLocaleOwner(null);
      return;
    }
    void syncLocaleFromServer();
  }, [isLoaded, isSignedIn]);

  return null;
}

function ClerkSessionMenu({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation();
  const clerk = useClerk();
  const { isSignedIn } = useAuth();
  const { auth } = useAppAuth();
  const { mode } = useTheme();

  if (!isSignedIn) {
    return (
      <>
        <Link
          to={APP_PATHS.signIn}
          className="user-menu-item"
          role="menuitem"
          tabIndex={-1}
          onClick={onClose}
        >
          {t('app.signIn')}
        </Link>
        <div className="user-menu-divider" role="separator" />
        <LanguageSelector syncRemote={false} />
        <UiStyleSelector />
        <LegalMenuItem />
      </>
    );
  }

  return (
    <>
      <button
        type="button"
        className="user-menu-item text-left"
        role="menuitem"
        tabIndex={-1}
        onClick={() => {
          onClose();
          clerk.openUserProfile({
            appearance: buildClerkProfileAppearance(mode),
          });
        }}
      >
        {t('app.profile')}
      </button>
      <div className="user-menu-divider" role="separator" />
      <LanguageSelector syncRemote />
      <UiStyleSelector />
      <LegalMenuItem />
      {auth.status === 'authenticated' && auth.isAdmin ? (
        <Link
          to={APP_PATHS.admin}
          className="user-menu-item"
          role="menuitem"
          tabIndex={-1}
          onClick={onClose}
        >
          {t('app.admin')}
        </Link>
      ) : null}
      <button
        type="button"
        className="user-menu-item text-left"
        role="menuitem"
        tabIndex={-1}
        onClick={() => {
          onClose();
          bindLocaleOwner(null);
          void clerk.signOut({ redirectUrl: APP_PATHS.home });
        }}
      >
        {t('app.signOut')}
      </button>
    </>
  );
}

export function Layout() {
  const location = useLocation();
  const { t } = useTranslation();
  const { mode, toggleMode } = useTheme();
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const { menuRef, triggerRef, onMenuKeyDown } = useRovingMenu(userMenuOpen, setUserMenuOpen);
  const clerkEnabled = Boolean(CLERK_PUBLISHABLE_KEY);
  const userMenuId = 'budgetplanner-user-menu';

  return (
    <div className="flex min-h-screen flex-col">
      <a href="#main-content" className="skip-link">
        {t('app.skipToContent')}
      </a>
      {clerkEnabled ? <ClerkTokenBridge /> : null}
      {clerkEnabled ? <ClerkDalAppNav /> : <DalAppNav currentAppId={APP_ID} />}
      <header className="no-print safe-px relative z-30 pt-4 pb-2">
        <div className="mx-auto flex h-14 w-full max-w-3xl items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-2">
            <Link
              to={APP_PATHS.home}
              className="brand-lockup w-fit min-w-0"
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
              <img
                src={feathers}
                alt="Dark Avian Labs feather mark"
                className="brand-lockup__icon"
              />
              <span className="brand-lockup__title hidden sm:inline">{APP_DISPLAY_NAME}</span>
            </Link>
            <span
              className="text-muted shrink-0 font-mono text-[10px] leading-none tracking-wide opacity-70"
              title={`Client ${APP_VERSION}`}
            >
              v{APP_VERSION}
            </span>
          </div>

          <div className="flex items-center justify-end gap-2">
            {clerkEnabled ? <PlanSwitcher /> : null}
            <button
              type="button"
              className="icon-toggle-btn"
              onClick={toggleMode}
              aria-label={t('app.theme')}
              title={t('app.theme')}
            >
              <MaterialSymbol name={mode === 'dark' ? 'light_mode' : 'dark_mode'} />
            </button>

            <div ref={menuRef} className="relative">
              <button
                ref={triggerRef}
                type="button"
                className="icon-toggle-btn"
                aria-haspopup="menu"
                aria-expanded={userMenuOpen}
                aria-controls={userMenuOpen ? userMenuId : undefined}
                aria-label={t('app.userMenu')}
                onClick={() => setUserMenuOpen((prev) => !prev)}
              >
                <MaterialSymbol name="person" filled />
              </button>
              {userMenuOpen ? (
                <Menu>
                  <div
                    id={userMenuId}
                    role="menu"
                    aria-orientation="vertical"
                    onKeyDown={onMenuKeyDown}
                  >
                    {clerkEnabled ? (
                      <ClerkSessionMenu onClose={() => setUserMenuOpen(false)} />
                    ) : (
                      <>
                        <LanguageSelector syncRemote={false} />
                        <UiStyleSelector />
                        <LegalMenuItem />
                      </>
                    )}
                  </div>
                </Menu>
              ) : null}
            </div>
          </div>
        </div>
      </header>
      <main
        id="main-content"
        className="safe-px relative z-0 flex-1 pb-[calc(6rem+env(safe-area-inset-bottom))]"
      >
        <div className="mx-auto w-full max-w-3xl">
          <ChunkErrorBoundary>
            <Suspense
              fallback={
                <p className="text-muted py-6 text-sm" role="status">
                  {t('app.loading')}
                </p>
              }
            >
              <Outlet />
            </Suspense>
          </ChunkErrorBoundary>
        </div>
      </main>
      <StaleClientUpdateBanner appVersion={APP_VERSION} />
    </div>
  );
}
