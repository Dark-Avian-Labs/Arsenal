import type { ReactNode } from 'react';
import { Link, useLocation } from 'react-router';

import { useUiTranslation } from '../i18n/instance';
import { useAppShell } from '../shell/appShell';
import { AccountRequired } from './AccountRequired';
import { useAuth } from './AuthContext';
import { safeAuthRedirectPath } from './authRedirect';

interface ProtectedRouteProps {
  children: ReactNode;
  requireAdmin?: boolean;
  pending?: ReactNode;
}

export function ProtectedRoute({ children, requireAdmin = false, pending }: ProtectedRouteProps) {
  const { t } = useUiTranslation();
  const { paths } = useAppShell();
  const { auth, refresh } = useAuth();
  const location = useLocation();
  const returnTo =
    safeAuthRedirectPath(`${location.pathname}${location.search}${location.hash}`) ?? paths.home;

  if (auth.status === 'loading') {
    if (pending) return pending;
    return (
      <div className="flex min-h-[40vh] items-center justify-center">
        <p className="text-muted text-sm">{t('auth.checkingSession')}</p>
      </div>
    );
  }
  if (auth.status === 'error') {
    return (
      <div className="glass-panel mx-auto mt-16 max-w-md p-8 text-center" role="alert">
        <h1 className="text-lg font-semibold">{t('auth.sessionErrorTitle')}</h1>
        <p className="text-muted mt-2 text-sm">{t('auth.sessionErrorBody')}</p>
        <button type="button" className="btn btn-accent mt-4" onClick={() => void refresh()}>
          {t('common.retry')}
        </button>
      </div>
    );
  }
  if (auth.status !== 'authenticated') {
    return <AccountRequired returnTo={returnTo} />;
  }
  if (requireAdmin && auth.isAdmin !== true) {
    return (
      <div className="glass-panel mx-auto mt-16 max-w-md p-8 text-center" role="alert">
        <h1 className="text-lg font-semibold">{t('auth.adminRequiredTitle')}</h1>
        <p className="text-muted mt-2 text-sm">{t('auth.adminRequiredBody')}</p>
        <Link to={paths.home} className="btn btn-secondary mt-4 inline-flex">
          {t('common.goHome')}
        </Link>
      </div>
    );
  }
  return <>{children}</>;
}
