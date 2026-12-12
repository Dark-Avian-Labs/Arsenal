import { ClerkProvider } from '@clerk/react';
import { ui } from '@clerk/ui';
import { AppShellProvider, AuthProvider } from '@dark-avian-labs/ui';
import { useTranslation } from 'react-i18next';
import { Outlet } from 'react-router';

import {
  APP_DISPLAY_NAME,
  APP_ID,
  APP_VERSION,
  LEGAL_ENTITY_NAME,
  LEGAL_PAGE_URL,
} from './app/config';
import { APP_PATHS } from './app/paths';
import { BuildStorageProvider } from './context/BuildStorageContext';
import { CompareProvider } from './context/CompareContext';
import { tr } from './i18n/tr';

const publishableKey = import.meta.env.VITE_CLERK_PUBLISHABLE_KEY?.trim() ?? '';

const shell = {
  appName: APP_DISPLAY_NAME,
  appId: APP_ID,
  version: APP_VERSION,
  clerkEnabled: publishableKey.length > 0,
  legalPageUrl: LEGAL_PAGE_URL,
  legalEntityName: LEGAL_ENTITY_NAME,
  searchPlaceholder: tr('app.searchEquipment'),
  paths: APP_PATHS,
};

export function App() {
  const { t } = useTranslation();
  if (!publishableKey) {
    return (
      <AppShellProvider value={shell}>
        <div className="flex min-h-screen items-center justify-center p-6 text-center" role="alert">
          <p className="text-muted text-sm">{t('auth.notConfigured')}</p>
        </div>
      </AppShellProvider>
    );
  }

  return (
    <AppShellProvider value={shell}>
      <ClerkProvider
        ui={ui}
        publishableKey={publishableKey}
        signInUrl={APP_PATHS.signIn}
        signUpUrl={APP_PATHS.signUp}
        afterSignOutUrl={APP_PATHS.home}
      >
        <AuthProvider>
          <BuildStorageProvider>
            <CompareProvider>
              <Outlet />
            </CompareProvider>
          </BuildStorageProvider>
        </AuthProvider>
      </ClerkProvider>
    </AppShellProvider>
  );
}
