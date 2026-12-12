import { SignIn } from '@clerk/react';
import { Navigate, useSearchParams } from 'react-router';

import { buildClerkAppearance, ClerkAuthShell } from '../clerk/index';
import { useUiTranslation } from '../i18n/instance';
import { useAppShell } from '../shell/appShell';
import { useTheme } from '../theme/ThemeContext';
import { buildAuthPagePath, getAuthRedirectUrl } from './authRedirect';

export function SignInPage({
  routing = 'path',
  title,
  subtitle,
  fallbackPath,
}: {
  routing?: 'path' | 'hash';
  title?: string;
  subtitle?: string;
  fallbackPath?: string;
} = {}) {
  const { t } = useUiTranslation();
  const { appName, clerkEnabled, paths } = useAppShell();
  const { mode } = useTheme();
  const [searchParams] = useSearchParams();
  const redirectUrl = getAuthRedirectUrl(searchParams, fallbackPath ?? paths.home);

  if (!clerkEnabled) {
    return <Navigate to={paths.home} replace />;
  }

  const appearance = buildClerkAppearance(mode);
  const signUpUrl = buildAuthPagePath(paths.signUp, redirectUrl);
  const shellTitle = title ?? t('auth.signIn');
  const shellSubtitle = subtitle ?? t('auth.signInSubtitle', { appName });

  if (routing === 'hash') {
    return (
      <ClerkAuthShell title={shellTitle} subtitle={shellSubtitle}>
        <SignIn
          routing="hash"
          signUpUrl={signUpUrl}
          fallbackRedirectUrl={redirectUrl}
          appearance={appearance}
        />
      </ClerkAuthShell>
    );
  }

  return (
    <ClerkAuthShell title={shellTitle} subtitle={shellSubtitle}>
      <SignIn
        routing="path"
        path={paths.signIn}
        signUpUrl={signUpUrl}
        fallbackRedirectUrl={redirectUrl}
        appearance={appearance}
      />
    </ClerkAuthShell>
  );
}
