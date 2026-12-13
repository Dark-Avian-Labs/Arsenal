import { useUser } from '@clerk/react';
import { Suspense, type ReactNode } from 'react';
import { Link, Outlet, useLocation } from 'react-router';

import feathers from '../assets/feathers.svg';
import { ChunkErrorBoundary } from '../components/ChunkErrorBoundary';
import { Bone, PageSkeleton } from '../components/PageSkeleton';
import { useUiTranslation } from '../i18n/instance';
import type { Locale } from '../i18n/locale';
import { MaterialSymbol } from '../icons';
import { isSentinelAdmin } from '../lib/dalAppNav';
import { useAppShell } from '../shell/appShell';
import { useTheme } from '../theme/ThemeContext';
import { DalAppNav } from './DalAppNav';
import { SearchBar } from './SearchBar';
import { StaleClientUpdateBanner } from './StaleClientUpdateBanner';
import { UserMenu } from './UserMenu';

export interface LayoutProps {
  navItems?: ReactNode;
  headerSlot?: ReactNode;
  subheaderSlot?: ReactNode;
  width?: 'wide' | 'narrow';
  showSearch?: boolean;
  adminPath?: string;
  reloadHome?: boolean;
  /** Show the shared language selector in the user menu. Defaults to true. */
  showLocaleSwitcher?: boolean;
  /** Runs after the user picks a language (e.g. to save it on the server). */
  onLocaleChange?: (locale: Locale) => void | Promise<void>;
  /** App-specific settings shown in the user menu below the UI style selector. */
  userMenuExtraSettings?: ReactNode;
  /** Shown while a lazy route is still loading. Defaults to a short placeholder. */
  suspenseFallback?: ReactNode;
}

function ClerkDalAppNav({ currentAppId }: { currentAppId: string }) {
  const { isLoaded, user } = useUser();
  return (
    <DalAppNav
      currentAppId={currentAppId}
      showSentinel={isLoaded && isSentinelAdmin(user?.publicMetadata)}
    />
  );
}

export function Layout({
  navItems,
  headerSlot,
  subheaderSlot,
  width = 'wide',
  showSearch = true,
  adminPath,
  reloadHome = true,
  showLocaleSwitcher = true,
  onLocaleChange,
  userMenuExtraSettings,
  suspenseFallback,
}: LayoutProps = {}) {
  const { t } = useUiTranslation();
  const location = useLocation();
  const { appName, appId, version, clerkEnabled, paths } = useAppShell();
  const { mode, toggleMode } = useTheme();
  const frame = width === 'narrow' ? 'max-w-3xl' : 'max-w-[2000px]';

  return (
    <div className="flex min-h-screen flex-col">
      <a href="#main-content" className="skip-link">
        {t('layout.skipToContent')}
      </a>
      {clerkEnabled ? <ClerkDalAppNav currentAppId={appId} /> : <DalAppNav currentAppId={appId} />}
      <header className="relative z-30 min-h-14 px-6">
        <div
          className={`mx-auto grid min-h-14 w-full ${frame} grid-cols-[1fr_auto_1fr] items-center gap-4`}
        >
          <div className="flex w-fit max-w-full min-w-0 items-baseline gap-2 justify-self-start">
            <Link
              to={paths.home}
              className="brand-lockup w-fit"
              onClick={(event) => {
                if (!reloadHome) return;
                if (
                  event.metaKey ||
                  event.ctrlKey ||
                  event.shiftKey ||
                  event.altKey ||
                  event.button !== 0 ||
                  location.pathname !== paths.home
                ) {
                  return;
                }
                event.preventDefault();
                window.location.reload();
              }}
            >
              <img src={feathers} alt={t('layout.brandAlt')} className="brand-lockup__icon" />
              <span className="brand-lockup__title">{appName}</span>
            </Link>
            <span
              className="text-muted font-mono text-[11px] leading-none"
              title={t('layout.clientVersion', { version })}
            >
              v{version}
            </span>
            {navItems}
          </div>

          <div className="justify-self-center">
            {headerSlot ?? (showSearch ? <SearchBar /> : null)}
          </div>

          <div className="flex flex-wrap items-center justify-end gap-3">
            <button
              type="button"
              className="icon-toggle-btn"
              onClick={toggleMode}
              aria-label={mode === 'dark' ? t('layout.switchToLight') : t('layout.switchToDark')}
              title={mode === 'dark' ? t('layout.switchToLight') : t('layout.switchToDark')}
            >
              {mode === 'dark' ? (
                <MaterialSymbol name="light_mode" filled />
              ) : (
                <MaterialSymbol name="dark_mode" filled />
              )}
            </button>
            <UserMenu
              adminPath={adminPath}
              showLocaleSwitcher={showLocaleSwitcher}
              onLocaleChange={onLocaleChange}
              extraSettings={userMenuExtraSettings}
              menuId="appbase-user-menu"
            />
          </div>
        </div>
      </header>
      {subheaderSlot}
      <main id="main-content" className="relative z-0 flex-1 px-6 pb-6">
        <div className={`mx-auto w-full ${frame}`}>
          <ChunkErrorBoundary>
            <Suspense
              fallback={
                suspenseFallback ?? (
                  <PageSkeleton className="space-y-3 py-6">
                    <Bone className="h-8 w-48" />
                    <Bone className="h-4 w-full max-w-xl" />
                    <Bone className="h-4 w-2/3 max-w-md" />
                  </PageSkeleton>
                )
              }
            >
              <Outlet />
            </Suspense>
          </ChunkErrorBoundary>
        </div>
      </main>
      <StaleClientUpdateBanner appVersion={version} />
    </div>
  );
}
