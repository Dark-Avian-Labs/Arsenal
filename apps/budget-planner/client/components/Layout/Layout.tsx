import { useAuth, useUser } from '@clerk/react';
import {
  ChunkErrorBoundary,
  DalAppNav,
  MaterialSymbol,
  StaleClientUpdateBanner,
  UserMenu,
  isSentinelAdmin,
  useTheme,
} from '@dark-avian-labs/ui';
import feathers from '@dark-avian-labs/ui/feathers.svg';
import { Suspense, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, Outlet, useLocation } from 'react-router';

import { APP_DISPLAY_NAME, APP_ID, APP_VERSION, CLERK_PUBLISHABLE_KEY } from '../../app/config';
import { APP_PATHS } from '../../app/paths';
import { saveUserLocale, syncLocaleFromServer } from '../../lib/locale';
import { PlanSwitcher } from './PlanSwitcher';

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
    if (!isLoaded || !isSignedIn) return;
    void syncLocaleFromServer();
  }, [isLoaded, isSignedIn]);

  return null;
}

export function Layout() {
  const location = useLocation();
  const { t } = useTranslation();
  const { mode, toggleMode } = useTheme();
  const clerkEnabled = Boolean(CLERK_PUBLISHABLE_KEY);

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
              <img src={feathers} alt={t('ui:layout.brandAlt')} className="brand-lockup__icon" />
              <span className="brand-lockup__title hidden sm:inline">{APP_DISPLAY_NAME}</span>
            </Link>
            <span
              className="text-muted shrink-0 font-mono text-[10px] leading-none tracking-wide opacity-70"
              title={t('ui:layout.clientVersion', { version: APP_VERSION })}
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

            <UserMenu
              adminPath={APP_PATHS.admin}
              onLocaleChange={saveUserLocale}
              menuId="budgetplanner-user-menu"
            />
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
