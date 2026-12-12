import { SignUpPage as SharedSignUpPage } from '@dark-avian-labs/ui';
import { useTranslation } from 'react-i18next';

import { getAuthFallbackRedirect } from './authRedirect';

export function SignUpPage() {
  const { t } = useTranslation();
  return (
    <SharedSignUpPage
      routing="hash"
      title={t('signUp.title')}
      subtitle={t('signUp.subtitle')}
      fallbackPath={getAuthFallbackRedirect()}
    />
  );
}
