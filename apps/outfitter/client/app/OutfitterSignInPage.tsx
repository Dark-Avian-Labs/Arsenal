import { SignInPage } from '@dark-avian-labs/ui';
import { useTranslation } from 'react-i18next';

export function OutfitterSignInPage() {
  const { t } = useTranslation();
  return <SignInPage subtitle={t('app.signInSubtitle')} />;
}
