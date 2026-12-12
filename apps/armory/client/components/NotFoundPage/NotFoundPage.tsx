import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';

import { APP_PATHS } from '../../app/paths';

export function NotFoundPage() {
  const { t } = useTranslation();
  return (
    <div className="flex min-h-screen items-center justify-center p-6">
      <div className="space-y-3 text-center">
        <span
          className="text-muted/80 block text-8xl leading-none font-bold"
          role="status"
          aria-label={t('notFound.aria')}
        >
          404
        </span>
        <h1 className="text-2xl font-semibold">{t('notFound.title')}</h1>
        <p className="text-muted text-sm">{t('notFound.body')}</p>
        <Link
          to={APP_PATHS.home}
          className="btn btn-accent inline-flex items-center justify-center text-sm"
        >
          {t('notFound.goHome')}
        </Link>
      </div>
    </div>
  );
}
