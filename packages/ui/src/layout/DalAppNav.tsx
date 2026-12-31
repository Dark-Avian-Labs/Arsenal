import { useUser } from '@clerk/react';

import feathers from '../assets/feathers.svg';
import { useUiTranslation } from '../i18n/instance';
import { isIconName, MaterialSymbol } from '../icons';
import {
  appIdsMatch,
  dalAppNavEntries,
  hiddenAppIds,
  isSentinelAdmin,
  visibleDalAppNavApps,
  type DalAppNavEntry,
} from '../lib/dalAppNav';
import { useAppShell } from '../shell/appShell';
import { useTheme } from '../theme/ThemeContext';
import { UserMenu, type UserMenuProps } from './UserMenu';

function AppLinks({ apps }: { apps: DalAppNavEntry[] }) {
  const { appId } = useAppShell();
  const { t } = useUiTranslation();
  if (!apps.length) return null;
  return (
    <nav aria-label={t('appNav.label')}>
      {apps.map((app) => (
        <a
          key={app.id}
          href={app.href}
          aria-label={app.name}
          aria-current={appIdsMatch(app.id, appId) ? 'page' : undefined}
        >
          {isIconName(app.icon) && <MaterialSymbol name={app.icon} />}
          {app.name}
        </a>
      ))}
    </nav>
  );
}

function ClerkAppLinks() {
  const { user, isLoaded } = useUser();
  if (!isLoaded) return null;
  return (
    <AppLinks
      apps={visibleDalAppNavApps(
        dalAppNavEntries(),
        isSentinelAdmin(user?.publicMetadata),
        hiddenAppIds(user?.unsafeMetadata),
      )}
    />
  );
}

export function DalAppNav(props: UserMenuProps) {
  const { clerkEnabled } = useAppShell();
  const { t } = useUiTranslation();
  const { mode, toggleMode } = useTheme();
  const label = mode === 'dark' ? t('layout.switchToLight') : t('layout.switchToDark');
  return (
    <div className="dal-app-nav no-print">
      <strong>
        <img src={feathers} alt="" />
        Arsenal
      </strong>
      {clerkEnabled ? (
        <ClerkAppLinks />
      ) : (
        <AppLinks apps={visibleDalAppNavApps(dalAppNavEntries(), false)} />
      )}
      <div className="flex items-center gap-2">
        <button
          type="button"
          className="icon-toggle-btn"
          onClick={toggleMode}
          aria-label={label}
          title={label}
        >
          <MaterialSymbol name={mode === 'dark' ? 'light_mode' : 'dark_mode'} filled />
        </button>
        <UserMenu {...props} />
      </div>
    </div>
  );
}
