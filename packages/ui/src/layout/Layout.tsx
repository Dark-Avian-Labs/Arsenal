import { useClerk, useUser } from '@clerk/react';
import { Suspense, useState, type ReactNode } from 'react';
import { Link, Outlet, useLocation } from 'react-router';

import feathers from '../assets/feathers.svg';
import { useAuth } from '../auth/AuthContext';
import { buildClerkProfileAppearance } from '../clerk/index';
import { ChunkErrorBoundary } from '../components/ChunkErrorBoundary';
import { Menu } from '../components/Menu';
import { UiStyleSelector } from '../components/UiStyleSelector';
import { useRovingMenu } from '../components/useRovingMenu';
import { useUiTranslation } from '../i18n/instance';
import type { Locale } from '../i18n/locale';
import { LocaleSwitcher } from '../i18n/LocaleSwitcher';
import { MaterialSymbol } from '../icons';
import { isSentinelAdmin } from '../lib/dalAppNav';
import { useAppShell } from '../shell/appShell';
import { useTheme } from '../theme/ThemeContext';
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
}

function MenuPreferences({
  showLocaleSwitcher,
  onLocaleChange,
}: {
  showLocaleSwitcher: boolean;
  onLocaleChange?: (locale: Locale) => void | Promise<void>;
}) {
  return (
    <>
      {showLocaleSwitcher ? <LocaleSwitcher onLocaleChange={onLocaleChange} /> : null}
      <UiStyleSelector />
    </>
  );
}

function LegalMenuItem({ href }: { href: string }) {
  const { t } = useUiTranslation();
  const external = href.startsWith('http');
  return (
    <a
      href={href}
      className="user-menu-item"
      role="menuitem"
      tabIndex={-1}
      target={external ? '_blank' : undefined}
      rel={external ? 'noreferrer' : undefined}
    >
      {t('layout.legal')}
    </a>
  );
}

function ClerkUserMenuItems({
  onClose,
  adminPath,
  legalPageUrl,
  showLocaleSwitcher,
  onLocaleChange,
}: {
  onClose: () => void;
  adminPath?: string;
  legalPageUrl: string;
  showLocaleSwitcher: boolean;
  onLocaleChange?: (locale: Locale) => void | Promise<void>;
}) {
  const { t } = useUiTranslation();
  const { paths } = useAppShell();
  const { mode } = useTheme();
  const { auth } = useAuth();
  const clerk = useClerk();
  const isLoggedIn = auth.status === 'authenticated';

  if (!isLoggedIn) {
    return (
      <>
        <Link
          to={paths.signIn}
          className="user-menu-item"
          role="menuitem"
          tabIndex={-1}
          onClick={onClose}
        >
          {t('layout.signIn')}
        </Link>
        <div className="user-menu-divider" role="separator" />
        <MenuPreferences showLocaleSwitcher={showLocaleSwitcher} onLocaleChange={onLocaleChange} />
        <LegalMenuItem href={legalPageUrl} />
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
        {t('layout.profile')}
      </button>
      <div className="user-menu-divider" role="separator" />
      <MenuPreferences showLocaleSwitcher={showLocaleSwitcher} onLocaleChange={onLocaleChange} />
      <LegalMenuItem href={legalPageUrl} />
      {adminPath && auth.status === 'authenticated' && auth.isAdmin === true ? (
        <Link
          to={adminPath}
          className="user-menu-item"
          role="menuitem"
          tabIndex={-1}
          onClick={onClose}
        >
          {t('layout.admin')}
        </Link>
      ) : null}
      <button
        type="button"
        className="user-menu-item text-left"
        role="menuitem"
        tabIndex={-1}
        onClick={() => {
          onClose();
          void clerk.signOut({ redirectUrl: paths.home });
        }}
      >
        {t('layout.signOut')}
      </button>
    </>
  );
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
}: LayoutProps = {}) {
  const { t } = useUiTranslation();
  const location = useLocation();
  const { appName, appId, version, clerkEnabled, legalPageUrl, paths } = useAppShell();
  const { mode, toggleMode } = useTheme();
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const frame = width === 'narrow' ? 'max-w-3xl' : 'max-w-[2000px]';
  const { menuRef, triggerRef, onMenuKeyDown } = useRovingMenu(userMenuOpen, setUserMenuOpen);
  const userMenuId = 'appbase-user-menu';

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
            <div ref={menuRef} className="relative">
              <button
                ref={triggerRef}
                type="button"
                className="icon-toggle-btn"
                aria-haspopup="menu"
                aria-expanded={userMenuOpen}
                aria-controls={userMenuOpen ? userMenuId : undefined}
                aria-label={t('layout.userMenu')}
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
                      <ClerkUserMenuItems
                        adminPath={adminPath}
                        legalPageUrl={legalPageUrl}
                        showLocaleSwitcher={showLocaleSwitcher}
                        onLocaleChange={onLocaleChange}
                        onClose={() => setUserMenuOpen(false)}
                      />
                    ) : (
                      <>
                        <MenuPreferences
                          showLocaleSwitcher={showLocaleSwitcher}
                          onLocaleChange={onLocaleChange}
                        />
                        <LegalMenuItem href={legalPageUrl} />
                      </>
                    )}
                  </div>
                </Menu>
              ) : null}
            </div>
          </div>
        </div>
      </header>
      {subheaderSlot}
      <main id="main-content" className="relative z-0 flex-1 px-6 pb-6">
        <div className={`mx-auto w-full ${frame}`}>
          <ChunkErrorBoundary>
            <Suspense
              fallback={
                <p className="text-muted py-6 text-sm" role="status">
                  {t('common.loading')}
                </p>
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
