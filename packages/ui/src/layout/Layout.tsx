import { Suspense, type ReactNode } from 'react';
import { Link, Outlet, useLocation } from 'react-router';

import { ChunkErrorBoundary } from '../components/ChunkErrorBoundary';
import { Bone, PageSkeleton } from '../components/PageSkeleton';
import { useUiTranslation } from '../i18n/instance';
import type { Locale } from '../i18n/locale';
import { useAppShell } from '../shell/appShell';
import { DalAppNav } from './DalAppNav';
import { SearchBar } from './SearchBar';
import { StaleClientUpdateBanner } from './StaleClientUpdateBanner';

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
  const { appName, version, paths } = useAppShell();
  const frame = width === 'narrow' ? 'max-w-3xl' : 'max-w-[2000px]';

  return (
    <div className="flex min-h-screen flex-col">
      <a href="#main-content" className="skip-link">
        {t('layout.skipToContent')}
      </a>
      <DalAppNav
        adminPath={adminPath}
        showLocaleSwitcher={showLocaleSwitcher}
        onLocaleChange={onLocaleChange}
        extraSettings={userMenuExtraSettings}
        menuId="appbase-user-menu"
      />
      <header className="arsenal-masthead relative z-30 min-h-14 px-6">
        <div
          className={`arsenal-tools mx-auto min-h-14 w-full ${frame} grid-cols-[1fr_auto_1fr] items-center`}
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
