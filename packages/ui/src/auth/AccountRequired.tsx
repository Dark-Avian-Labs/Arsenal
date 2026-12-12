import { Link } from 'react-router';

import { useUiTranslation } from '../i18n/instance';
import { useAppShell } from '../shell/appShell';
import { buildAuthPagePath } from './authRedirect';

export function AccountRequired({ returnTo }: { returnTo: string }) {
  const { t } = useUiTranslation();
  const { appName, paths } = useAppShell();
  const signInPath = buildAuthPagePath(paths.signIn, returnTo);
  const signUpPath = buildAuthPagePath(paths.signUp, returnTo);

  return (
    <div className="mx-auto flex max-w-lg flex-col items-center justify-center px-6 py-12 text-center">
      <div className="glass-panel w-full p-8">
        <h1 className="text-foreground mb-3 text-2xl font-semibold tracking-tight">
          {t('auth.signInToUse', { appName })}
        </h1>
        <p className="text-muted mb-6 text-sm leading-relaxed">{t('auth.accountRequired')}</p>
        <div className="flex flex-col gap-3 sm:flex-row sm:justify-center">
          <Link to={signUpPath} className="btn btn-accent w-full sm:w-auto">
            {t('auth.createAccount')}
          </Link>
          <Link to={signInPath} className="btn btn-secondary w-full sm:w-auto">
            {t('auth.signIn')}
          </Link>
        </div>
      </div>
    </div>
  );
}
