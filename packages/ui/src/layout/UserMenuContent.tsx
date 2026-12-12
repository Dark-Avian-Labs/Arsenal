import { Fragment, type ReactNode } from 'react';
import { Link } from 'react-router';

import { UiStyleSelector } from '../components/UiStyleSelector';
import { useUiTranslation } from '../i18n/instance';
import type { Locale } from '../i18n/locale';
import { LocaleSwitcher } from '../i18n/LocaleSwitcher';
import { getUserMenuEntries, type UserMenuEntryId } from './userMenuModel';

export interface UserMenuContentProps {
  authEnabled: boolean;
  signedIn: boolean;
  isAdmin: boolean;
  /** Where the Admin item links to. Admin is hidden when this is not set. */
  adminPath?: string;
  signInPath: string;
  legalHref: string;
  onClose: () => void;
  onOpenProfile: () => void;
  onSignOut: () => void;
  showLocaleSwitcher?: boolean;
  /** Runs after a signed-in user picks a language (e.g. to save it on the server). */
  onLocaleChange?: (locale: Locale) => void | Promise<void>;
  /** App-specific settings, shown right below the UI style selector and above the divider. */
  extraSettings?: ReactNode;
}

/** Presentational user-menu body: renders the entries of getUserMenuEntries in order. */
export function UserMenuContent({
  authEnabled,
  signedIn,
  isAdmin,
  adminPath,
  signInPath,
  legalHref,
  onClose,
  onOpenProfile,
  onSignOut,
  showLocaleSwitcher = true,
  onLocaleChange,
  extraSettings,
}: UserMenuContentProps) {
  const { t } = useUiTranslation();
  const external = legalHref.startsWith('http');
  const entries = getUserMenuEntries({
    authEnabled,
    signedIn,
    showAdmin: isAdmin && Boolean(adminPath),
    showLocaleSwitcher,
    hasExtraSettings: extraSettings != null && extraSettings !== false,
  });

  const render = (entry: UserMenuEntryId): ReactNode => {
    switch (entry) {
      case 'locale':
        return <LocaleSwitcher onLocaleChange={signedIn ? onLocaleChange : undefined} />;
      case 'uiStyle':
        return <UiStyleSelector />;
      case 'extraSettings':
        return extraSettings;
      case 'divider':
        return <div className="user-menu-divider" role="separator" />;
      case 'profile':
        return (
          <button
            type="button"
            className="user-menu-item text-left"
            role="menuitem"
            tabIndex={-1}
            onClick={() => {
              onClose();
              onOpenProfile();
            }}
          >
            {t('layout.profile')}
          </button>
        );
      case 'admin':
        return (
          <Link
            to={adminPath ?? '/'}
            className="user-menu-item"
            role="menuitem"
            tabIndex={-1}
            onClick={onClose}
          >
            {t('layout.admin')}
          </Link>
        );
      case 'legal':
        return (
          <a
            href={legalHref}
            className="user-menu-item"
            role="menuitem"
            tabIndex={-1}
            target={external ? '_blank' : undefined}
            rel={external ? 'noreferrer' : undefined}
          >
            {t('layout.legal')}
          </a>
        );
      case 'signIn':
        return (
          <Link
            to={signInPath}
            className="user-menu-item"
            role="menuitem"
            tabIndex={-1}
            onClick={onClose}
          >
            {t('layout.signIn')}
          </Link>
        );
      case 'signOut':
        return (
          <button
            type="button"
            className="user-menu-item text-left"
            role="menuitem"
            tabIndex={-1}
            onClick={() => {
              onClose();
              onSignOut();
            }}
          >
            {t('layout.signOut')}
          </button>
        );
    }
  };

  return (
    <>
      {entries.map((entry) => (
        <Fragment key={entry}>{render(entry)}</Fragment>
      ))}
    </>
  );
}
