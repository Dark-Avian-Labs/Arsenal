import { useUser } from '@clerk/react';
import {
  ChunkErrorBoundary,
  DalAppNav,
  MaterialSymbol,
  StaleClientUpdateBanner,
  UserMenu,
  isSentinelAdmin,
  useTheme,
} from '@dark-avian-labs/ui';
import { useAuth } from '@dark-avian-labs/ui';
import feathers from '@dark-avian-labs/ui/feathers.svg';
import worFavicon from '@dark-avian-labs/wor-assets/favicon.png';
import { useEffect, Suspense, type ReactNode, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, Outlet, useLocation } from 'react-router';

import { APP_DISPLAY_NAME, APP_ID, APP_VERSION } from '../../app/config';
import { APP_PATHS } from '../../app/paths';
import epic7Favicon from '../../assets/games/epic7/favicon.svg';
import warframeFavicon from '../../assets/games/warframe/favicon.svg';
import { rememberLastGamePath } from '../../features/auth/authRedirect';
import { LazySuspenseFallback } from '../ui/LazySuspenseFallback';
export type LayoutOutletContext = {
  setHeaderCenter: (node: ReactNode | null) => void;
  setHeaderActions: (node: ReactNode | null) => void;
  subheaderTarget: HTMLDivElement | null;
  setCollectionFill: (fill: boolean) => void;
};

export function Layout() {
  const { t } = useTranslation();
  const { mode, toggleMode } = useTheme();
  const location = useLocation();
  const { auth, refresh } = useAuth();
  const { isLoaded: clerkUserLoaded, user: clerkUser } = useUser();
  const showSentinel = clerkUserLoaded && isSentinelAdmin(clerkUser?.publicMetadata);
  const [headerCenter, setHeaderCenter] = useState<ReactNode | null>(null);
  const [headerActions, setHeaderActions] = useState<ReactNode | null>(null);
  const [subheaderTarget, setSubheaderTarget] = useState<HTMLDivElement | null>(null);
  const [collectionFill, setCollectionFill] = useState(false);
  const isWarframeRoute = location.pathname.startsWith(APP_PATHS.warframe);
  const isEpic7Route = location.pathname.startsWith(APP_PATHS.epic7);
  const isWorRoute = location.pathname.startsWith(APP_PATHS.wor);
  const adminPath = isWarframeRoute
    ? APP_PATHS.warframeAdmin
    : isEpic7Route
      ? APP_PATHS.epic7Admin
      : APP_PATHS.admin;
  const brandTitle = isWarframeRoute
    ? 'Warframe'
    : isEpic7Route
      ? 'Epic7'
      : isWorRoute
        ? 'Watcher of Realms'
        : '';
  const baseTitle = APP_DISPLAY_NAME;

  useEffect(() => {
    rememberLastGamePath(location.pathname);
  }, [location.pathname]);

  useEffect(() => {
    const path = location.pathname;
    let faviconHref = '/favicon.svg';
    if (path.startsWith(APP_PATHS.warframe)) {
      document.title = 'Codex - Warframe';
      faviconHref = warframeFavicon;
    } else if (path.startsWith(APP_PATHS.epic7)) {
      document.title = 'Codex - Epic7';
      faviconHref = epic7Favicon;
    } else if (path.startsWith(APP_PATHS.wor)) {
      document.title = 'Codex - Watcher of Realms';
      faviconHref = worFavicon;
    } else {
      document.title = 'Codex';
    }
    let favicon = document.querySelector<HTMLLinkElement>('link[rel~="icon"]');
    if (!favicon) {
      favicon = document.createElement('link');
      favicon.rel = 'icon';
      document.head.append(favicon);
    }
    favicon.removeAttribute('type');
    favicon.href = faviconHref;
  }, [location.pathname]);

  return (
    <div className="flex h-dvh max-h-dvh flex-col overflow-hidden">
      <a href="#main-content" className="skip-link">
        {t('layout.skipToContent')}
      </a>
      <DalAppNav currentAppId={APP_ID} showSentinel={showSentinel} />
      <header className="relative z-30 min-h-14 shrink-0 px-6">
        <div className="mx-auto grid min-h-14 w-full max-w-[2000px] grid-cols-[1fr_auto_1fr] items-center gap-4">
          <div className="flex w-fit max-w-full min-w-0 items-baseline gap-2 justify-self-start">
            <Link to={APP_PATHS.selector} className="brand-lockup w-fit">
              <img src={feathers} alt={t('layout.brandAlt')} className="brand-lockup__icon" />
              <span className="brand-lockup__title">{baseTitle}</span>
              {brandTitle.length > 0 ? (
                <span className="brand-lockup__title brand-lockup__title_small">{brandTitle}</span>
              ) : null}
            </Link>
            <span
              className="text-muted font-mono text-[11px] leading-none"
              title={t('layout.clientVersion', { version: APP_VERSION })}
            >
              v{APP_VERSION}
            </span>
          </div>

          <div className="justify-self-center">{headerCenter}</div>

          <div className="flex flex-wrap items-center justify-end gap-3">
            {headerActions}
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

            <UserMenu adminPath={adminPath} menuId="codex-user-menu" />
          </div>
        </div>
      </header>

      <div className="app-subheader relative z-20">
        <div
          ref={setSubheaderTarget}
          className="app-subheader-inner mx-auto w-full max-w-[2000px]"
        />
      </div>

      <main
        id="main-content"
        className={
          collectionFill
            ? 'collection-fill relative z-10 flex min-h-0 flex-1 flex-col overflow-hidden px-6 pb-4'
            : 'relative z-10 min-h-0 flex-1 overflow-y-auto px-6 pb-6'
        }
      >
        <div
          className={
            collectionFill
              ? 'mx-auto flex h-full min-h-0 w-full max-w-[2000px] flex-col'
              : 'mx-auto w-full max-w-[2000px]'
          }
        >
          {auth.status === 'error' ? (
            <div className="glass-panel mb-4 p-4" role="alert">
              <p className="text-sm">{t('layout.sessionError')}</p>
              <button
                type="button"
                className="btn btn-secondary mt-3"
                onClick={() => void refresh()}
              >
                {t('common.retry')}
              </button>
            </div>
          ) : null}
          <ChunkErrorBoundary>
            <Suspense fallback={<LazySuspenseFallback />}>
              <Outlet
                context={{ setHeaderCenter, setHeaderActions, subheaderTarget, setCollectionFill }}
              />
            </Suspense>
          </ChunkErrorBoundary>
        </div>
      </main>

      <StaleClientUpdateBanner appVersion={APP_VERSION} />
    </div>
  );
}
