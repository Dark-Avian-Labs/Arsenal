import { useClerk, useUser } from '@clerk/react';
import { useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

import { useAuth } from '../auth/AuthContext';
import { buildClerkProfileAppearance } from '../clerk/index';
import { Menu } from '../components/Menu';
import { useRovingMenu } from '../components/useRovingMenu';
import { useUiTranslation } from '../i18n/instance';
import type { Locale } from '../i18n/locale';
import { isIconName, MaterialSymbol } from '../icons';
import {
  dalAppNavEntries,
  hiddenAppIds,
  isSentinelAdmin,
  visibleDalAppNavApps,
} from '../lib/dalAppNav';
import { useAppShell } from '../shell/appShell';
import { useTheme } from '../theme/ThemeContext';
import { UserMenuContent } from './UserMenuContent';

export interface UserMenuProps {
  /** Where the Admin item links to (shown to signed-in admins only). */
  adminPath?: string;
  /** Show the shared language selector. Defaults to true. */
  showLocaleSwitcher?: boolean;
  /** Runs after the user picks a language (e.g. to save it on the server). */
  onLocaleChange?: (locale: Locale) => void | Promise<void>;
  /** App-specific settings rendered right below the UI style selector, above the divider. */
  extraSettings?: ReactNode;
  /** DOM id of the menu element. Defaults to "appbase-user-menu". */
  menuId?: string;
  /** Sign-in link. Defaults to the app shell sign-in path. */
  signInPath?: string;
}

function ClerkUserMenuContent({
  onClose,
  mountApps,
  mountIcon,
  ...props
}: Omit<UserMenuProps, 'menuId'> & {
  onClose: () => void;
  mountApps: (el: HTMLDivElement | null) => void;
  mountIcon: (el: HTMLDivElement | null) => void;
}) {
  const { paths, legalPageUrl } = useAppShell();
  const { mode } = useTheme();
  const { auth } = useAuth();
  const clerk = useClerk();
  const { t } = useUiTranslation();
  return (
    <UserMenuContent
      authEnabled
      signedIn={auth.status === 'authenticated'}
      isAdmin={auth.status === 'authenticated' && auth.isAdmin === true}
      adminPath={props.adminPath}
      signInPath={props.signInPath ?? paths.signIn}
      legalHref={legalPageUrl}
      onClose={onClose}
      onOpenProfile={() =>
        clerk.openUserProfile({
          appearance: buildClerkProfileAppearance(mode),
          customPages: [
            {
              label: t('appNav.profile'),
              url: 'arsenal',
              mount: mountApps,
              unmount: () => mountApps(null),
              mountIcon,
              unmountIcon: () => mountIcon(null),
            },
          ],
        })
      }
      onSignOut={() => void clerk.signOut({ redirectUrl: paths.home })}
      showLocaleSwitcher={props.showLocaleSwitcher}
      onLocaleChange={props.onLocaleChange}
      extraSettings={props.extraSettings}
    />
  );
}

/**
 * The user menu shared by every Arsenal app: trigger button plus the popup with
 * Language, UI style, (extra app settings), divider, Profile, Admin, Legal, Sign in/out.
 */
export function UserMenu({ menuId = 'appbase-user-menu', ...props }: UserMenuProps) {
  const { t } = useUiTranslation();
  const { clerkEnabled, legalPageUrl, paths } = useAppShell();
  // The menu closes before Clerk mounts the custom page.
  const [page, mountApps] = useState<HTMLDivElement | null>(null);
  const [icon, mountIcon] = useState<HTMLDivElement | null>(null);
  const [open, setOpen] = useState(false);
  const { menuRef, triggerRef, onMenuKeyDown } = useRovingMenu(open, setOpen);
  const close = () => setOpen(false);

  return (
    <div ref={menuRef} className="relative">
      <button
        ref={triggerRef}
        type="button"
        className="icon-toggle-btn"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        aria-label={t('layout.userMenu')}
        onClick={() => setOpen((prev) => !prev)}
        onKeyDown={(event) => {
          if (event.key === 'ArrowDown') {
            event.preventDefault();
            setOpen(true);
          }
        }}
      >
        <MaterialSymbol name="person" filled />
      </button>
      {page && createPortal(<AppVisibility />, page)}
      {icon && createPortal(<MaterialSymbol name="stacks" />, icon)}
      {open ? (
        <Menu>
          <div id={menuId} role="menu" aria-orientation="vertical" onKeyDown={onMenuKeyDown}>
            {clerkEnabled ? (
              <ClerkUserMenuContent
                mountApps={mountApps}
                mountIcon={mountIcon}
                {...props}
                onClose={close}
              />
            ) : (
              <UserMenuContent
                authEnabled={false}
                signedIn={false}
                isAdmin={false}
                signInPath={props.signInPath ?? paths.signIn}
                legalHref={legalPageUrl}
                onClose={close}
                onOpenProfile={close}
                onSignOut={close}
                showLocaleSwitcher={props.showLocaleSwitcher}
                onLocaleChange={props.onLocaleChange}
                extraSettings={props.extraSettings}
              />
            )}
          </div>
        </Menu>
      ) : null}
    </div>
  );
}

function AppVisibility() {
  const { user } = useUser();
  const { t } = useUiTranslation();
  const [pending, setPending] = useState<string[] | null>(null);
  const [failed, setFailed] = useState(false);
  if (!user) return null;
  const apps = visibleDalAppNavApps(dalAppNavEntries(), isSentinelAdmin(user.publicMetadata));
  const hidden = pending ?? hiddenAppIds(user.unsafeMetadata);
  async function save(hiddenApps: string[]) {
    if (!user || pending) return;
    setPending(hiddenApps);
    setFailed(false);
    try {
      await user.updateMetadata({ unsafeMetadata: { arsenal: { hiddenApps } } });
    } catch {
      setFailed(true);
    } finally {
      setPending(null);
    }
  }
  return (
    <fieldset
      disabled={pending !== null}
      aria-busy={pending !== null}
      className="text-foreground w-full"
    >
      <legend className="text-xl font-semibold">{t('appNav.profile')}</legend>
      <p className="text-muted my-3 text-sm">{t('appNav.help')}</p>
      {apps.map((app) => (
        <label
          key={app.id}
          className="border-glass-divider flex cursor-pointer items-center gap-3 border-b py-3 text-sm"
        >
          {isIconName(app.icon) && <MaterialSymbol name={app.icon} />}
          {app.name}
          <input
            type="checkbox"
            className="accent-accent ml-auto size-5"
            checked={!hidden.includes(app.id)}
            onChange={(event) =>
              void save(
                event.target.checked ? hidden.filter((id) => id !== app.id) : [...hidden, app.id],
              )
            }
          />
        </label>
      ))}
      <button
        className="btn btn-secondary mt-4"
        type="button"
        disabled={!hidden.length}
        onClick={() => void save([])}
      >
        {t('appNav.all')}
      </button>
      {failed && (
        <p role="alert" className="text-danger mt-3">
          {t('appNav.error')}
        </p>
      )}
    </fieldset>
  );
}
