import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';

import { APP_PATHS } from '../../app/paths';

export function NotFoundPage() {
  const { t } = useTranslation();
  return (
    <div className="flex min-h-screen items-center justify-center p-6">
      <section className="glass-shell mx-auto max-w-md space-y-3 p-8 text-center">
        <h1 className="text-foreground space-y-1">
          <span className="text-muted/80 block text-6xl leading-none font-bold">404</span>
          <span className="block text-xl font-semibold">{t('notFound.title')}</span>
        </h1>
        <p className="text-muted text-sm">{t('notFound.body')}</p>
        <Link
          to={APP_PATHS.home}
          className="text-accent hover:text-accent/80 mt-2 inline-block text-sm font-medium underline-offset-4 hover:underline"
        >
          {t('notFound.home')}
        </Link>
      </section>
    </div>
  );
}
