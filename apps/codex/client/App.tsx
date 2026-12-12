import { ui } from '@clerk/ui';
import {
  AppShellProvider,
  AuthProvider,
  ErrorBoundary,
  LocalizedClerkProvider,
} from '@dark-avian-labs/ui';
import { useTranslation } from 'react-i18next';
import { Outlet } from 'react-router';

import {
  APP_DISPLAY_NAME,
  APP_ID,
  APP_VERSION,
  LEGAL_ENTITY_NAME,
  LEGAL_PAGE_URL,
  SEARCH_PLACEHOLDER,
} from './app/config';
import { APP_PATHS } from './app/paths';

const publishableKey = import.meta.env.VITE_CLERK_PUBLISHABLE_KEY?.trim() ?? '';

const shell = {
  appName: APP_DISPLAY_NAME,
  appId: APP_ID,
  version: APP_VERSION,
  clerkEnabled: publishableKey.length > 0,
  legalPageUrl: LEGAL_PAGE_URL,
  legalEntityName: LEGAL_ENTITY_NAME,
  searchPlaceholder: SEARCH_PLACEHOLDER,
  paths: APP_PATHS,
};

export function App() {
  const { t } = useTranslation();
  if (!publishableKey) {
    return (
      <AppShellProvider value={shell}>
        <div className="flex min-h-screen items-center justify-center p-6 text-center">
          <p className="text-muted text-sm">{t('app.signInNotConfigured')}</p>
        </div>
      </AppShellProvider>
    );
  }

  return (
    <AppShellProvider value={shell}>
      <LocalizedClerkProvider
        ui={ui}
        publishableKey={publishableKey}
        signInUrl={APP_PATHS.signIn}
        signUpUrl={APP_PATHS.signUp}
        afterSignOutUrl={APP_PATHS.home}
      >
        <AuthProvider>
          <ErrorBoundary>
            <Outlet />
          </ErrorBoundary>
        </AuthProvider>
      </LocalizedClerkProvider>
    </AppShellProvider>
  );
}
