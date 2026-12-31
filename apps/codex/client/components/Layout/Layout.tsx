import {
  ChunkErrorBoundary,
  DalAppNav,
  SelectDropdown,
  StaleClientUpdateBanner,
} from '@dark-avian-labs/ui';
import { useAuth } from '@dark-avian-labs/ui';
import worFavicon from '@dark-avian-labs/wor-assets/favicon.png';
import { useEffect, Suspense, type ReactNode, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, Outlet, useLocation, useNavigate } from 'react-router';

import { APP_DISPLAY_NAME, APP_VERSION } from '../../app/config';
import { APP_PATHS } from '../../app/paths';
import epic7Favicon from '../../assets/games/epic7/favicon.svg';
import warframeFavicon from '../../assets/games/warframe/favicon.svg';
import { rememberLastGamePath } from '../../features/auth/authRedirect';
import { LazySuspenseFallback } from '../ui/LazySuspenseFallback';

const games = [
  { value: APP_PATHS.warframe, label: 'Warframe' },
  { value: APP_PATHS.epic7, label: 'Epic Seven' },
  { value: APP_PATHS.wor, label: 'Watcher of Realms' },
];

export type LayoutOutletContext = {
  setHeaderCenter: (node: ReactNode | null) => void;
  setHeaderActions: (node: ReactNode | null) => void;
  subheaderTarget: HTMLDivElement | null;
  setCollectionFill: (fill: boolean) => void;
};

export function Layout() {
  const { t } = useTranslation();
  const location = useLocation();
  const navigate = useNavigate();
  const { auth, refresh } = useAuth();
  const [headerCenter, setHeaderCenter] = useState<ReactNode | null>(null);
  const [headerActions, setHeaderActions] = useState<ReactNode | null>(null);
  const [subheaderTarget, setSubheaderTarget] = useState<HTMLDivElement | null>(null);
  const [collectionFill, setCollectionFill] = useState(false);
  const isWarframeRoute = location.pathname.startsWith(APP_PATHS.warframe);
  const isEpic7Route = location.pathname.startsWith(APP_PATHS.epic7);
  const adminPath = isWarframeRoute
    ? APP_PATHS.warframeAdmin
    : isEpic7Route
      ? APP_PATHS.epic7Admin
      : APP_PATHS.admin;
  const game = games.find(
    ({ value: path }) => location.pathname === path || location.pathname === `${path}/`,
  );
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
    <div className="flex h-[calc(100dvh-env(safe-area-inset-top)-env(safe-area-inset-bottom))] flex-col overflow-hidden">
      <a href="#main-content" className="skip-link">
        {t('layout.skipToContent')}
      </a>
      <DalAppNav adminPath={adminPath} menuId="codex-user-menu" />
      <header className="arsenal-masthead relative z-30 min-h-14 shrink-0 px-6">
        <div className="arsenal-tools mx-auto min-h-14 w-full max-w-[2000px] grid-cols-[1fr_auto_1fr] items-center">
          {game ? (
            <div className="game-switch">
              <span title={t('layout.clientVersion', { version: APP_VERSION })}>
                {APP_DISPLAY_NAME}
              </span>
              <SelectDropdown
                id="codex-game"
                triggerClassName="game-trigger"
                buttonAriaLabel={`${t('collection.game')}, ${game.label}`}
                value={game.value}
                options={games}
                placement="floating"
                preserveOrder
                onChange={(path) => navigate(path)}
              />
            </div>
          ) : (
            <div className="flex items-baseline gap-2">
              <Link to={APP_PATHS.selector} className="brand-lockup">
                <span className="brand-lockup__title">{APP_DISPLAY_NAME}</span>
              </Link>
              <span
                className="text-muted font-mono text-[11px]"
                title={t('layout.clientVersion', { version: APP_VERSION })}
              >
                v{APP_VERSION}
              </span>
            </div>
          )}
          <div className="justify-self-center">{headerCenter}</div>

          <div className="flex flex-wrap items-center justify-end gap-3">{headerActions}</div>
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
        onScrollCapture={(event) => {
          const rows = event.target;
          if (!collectionFill || !(rows instanceof HTMLElement) || rows.tagName !== 'TBODY') return;
          // Tie the compact header to this table so changing collections resets it.
          if (rows.scrollTop <= 0) rows.removeAttribute('data-browsing');
          else if (
            rows.scrollTop > 120 &&
            !rows.hasAttribute('data-browsing') &&
            window.matchMedia('(max-width: 740px)').matches
          )
            rows.setAttribute('data-browsing', '');
        }}
        className={
          collectionFill
            ? 'collection-fill relative z-10 flex min-h-0 flex-1 flex-col overflow-hidden pb-4 min-[901px]:px-6'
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
