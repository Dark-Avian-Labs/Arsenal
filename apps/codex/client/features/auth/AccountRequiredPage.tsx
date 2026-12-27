import { buildAuthPagePath } from '@dark-avian-labs/ui';
import { Trans, useTranslation } from 'react-i18next';
import { Link } from 'react-router';

import { LEGAL_PAGE_URL } from '../../app/config';
import { APP_PATHS } from '../../app/paths';
import { getAuthFallbackRedirect } from './authRedirect';

interface AccountRequiredPageProps {
  returnTo?: string;
}

export function AccountRequiredPage({ returnTo }: AccountRequiredPageProps) {
  const { t } = useTranslation();
  const authRedirectUrl =
    returnTo && returnTo.startsWith('/') ? returnTo : getAuthFallbackRedirect();
  const signUpPath = buildAuthPagePath(APP_PATHS.signUp, authRedirectUrl);
  const signInPath = buildAuthPagePath(APP_PATHS.signIn, authRedirectUrl);

  return (
    <div className="clerk-auth-page mx-auto max-w-lg px-6 text-center">
      <div className="glass-panel w-full p-8">
        <h1 className="text-foreground mb-3 text-2xl font-semibold tracking-tight">
          {t('landing.title')}
        </h1>
        <p className="text-muted mb-6 text-sm leading-relaxed">{t('landing.body')}</p>
        <div className="flex flex-col gap-3 sm:flex-row sm:justify-center">
          <Link to={signUpPath} className="btn btn-accent w-full sm:w-auto">
            {t('landing.createAccount')}
          </Link>
          <Link to={signInPath} className="btn btn-secondary w-full sm:w-auto">
            {t('landing.signIn')}
          </Link>
        </div>
        <p className="text-muted mt-5 text-xs">
          <Trans
            i18nKey="landing.orGoTo"
            components={{
              signUp: <Link className="text-accent hover:underline" to={signUpPath} />,
              signIn: <Link className="text-accent hover:underline" to={signInPath} />,
            }}
          />
        </p>
        <p className="text-muted mt-6 text-xs">
          <a
            href={LEGAL_PAGE_URL}
            target="_blank"
            rel="noreferrer"
            className="text-accent hover:underline"
          >
            {t('landing.legal')}
          </a>
        </p>
      </div>
    </div>
  );
}
