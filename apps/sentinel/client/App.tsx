import { ui } from '@clerk/ui';
import {
  AppShellProvider,
  AuthProvider,
  DisabledAuthProvider,
  LocalizedClerkProvider,
} from '@dark-avian-labs/ui';
import { useTranslation } from 'react-i18next';
import { Outlet } from 'react-router';

import {
  APP_DISPLAY_NAME,
  APP_ID,
  APP_VERSION,
  CLERK_ENABLED,
  CLERK_PUBLISHABLE_KEY,
  LEGAL_ENTITY_NAME,
  LEGAL_PAGE_URL,
} from './app/config';
import { APP_PATHS } from './app/paths';

export function App() {
  const { t } = useTranslation();
  const shell = {
    appName: APP_DISPLAY_NAME,
    appId: APP_ID,
    version: APP_VERSION,
    clerkEnabled: CLERK_ENABLED,
    legalPageUrl: LEGAL_PAGE_URL,
    legalEntityName: LEGAL_ENTITY_NAME,
    searchPlaceholder: t('app.searchPlaceholder'),
    paths: { home: APP_PATHS.home, signIn: APP_PATHS.signIn, signUp: APP_PATHS.signUp },
  };

  const page = !CLERK_ENABLED ? (
    <DisabledAuthProvider>
      <Outlet />
    </DisabledAuthProvider>
  ) : (
    <LocalizedClerkProvider
      ui={ui}
      publishableKey={CLERK_PUBLISHABLE_KEY}
      signInUrl={APP_PATHS.signIn}
      signUpUrl={APP_PATHS.signUp}
      afterSignOutUrl={APP_PATHS.home}
    >
      <AuthProvider>
        <Outlet />
      </AuthProvider>
    </LocalizedClerkProvider>
  );

  return <AppShellProvider value={shell}>{page}</AppShellProvider>;
}
