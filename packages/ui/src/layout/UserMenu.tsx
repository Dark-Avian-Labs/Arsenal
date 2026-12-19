import { useClerk } from '@clerk/react';
import { useState, type ReactNode } from 'react';

import { useAuth } from '../auth/AuthContext';
import { buildClerkProfileAppearance } from '../clerk/index';
import { Menu } from '../components/Menu';
import { useRovingMenu } from '../components/useRovingMenu';
import { useUiTranslation } from '../i18n/instance';
import type { Locale } from '../i18n/locale';
import { MaterialSymbol } from '../icons';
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
  ...props
}: Omit<UserMenuProps, 'menuId'> & { onClose: () => void }) {
  const { paths, legalPageUrl } = useAppShell();
  const { mode } = useTheme();
  const { auth } = useAuth();
  const clerk = useClerk();
  return (
    <UserMenuContent
      authEnabled
      signedIn={auth.status === 'authenticated'}
      isAdmin={auth.status === 'authenticated' && auth.isAdmin === true}
      adminPath={props.adminPath}
      signInPath={props.signInPath ?? paths.signIn}
      legalHref={legalPageUrl}
      onClose={onClose}
      onOpenProfile={() => clerk.openUserProfile({ appearance: buildClerkProfileAppearance(mode) })}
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
      {open ? (
        <Menu>
          <div id={menuId} role="menu" aria-orientation="vertical" onKeyDown={onMenuKeyDown}>
            {clerkEnabled ? (
              <ClerkUserMenuContent {...props} onClose={close} />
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
