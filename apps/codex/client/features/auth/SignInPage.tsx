import { SignInPage as SharedSignInPage } from '@dark-avian-labs/ui';
import { useTranslation } from 'react-i18next';

import { getAuthFallbackRedirect } from './authRedirect';

export function SignInPage() {
  const { t } = useTranslation();
  return (
    <SharedSignInPage
      routing="hash"
      title={t('signIn.title')}
      subtitle={t('signIn.subtitle')}
      fallbackPath={getAuthFallbackRedirect()}
    />
  );
}
