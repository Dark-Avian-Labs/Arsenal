import { Link } from 'react-router';

import { useUiTranslation } from '../i18n/instance';
import { useAppShell } from '../shell/appShell';

export function NotFoundPage() {
  const { t } = useUiTranslation();
  const { paths } = useAppShell();
  return (
    <section className="glass-panel mx-auto mt-16 max-w-md p-8 text-center">
      <h1 className="text-xl font-semibold">{t('notFound.title')}</h1>
      <p className="text-muted mt-2 text-sm">{t('notFound.body')}</p>
      <Link
        to={paths.home}
        className="text-accent mt-4 inline-block text-sm underline-offset-4 hover:underline"
      >
        {t('common.goHome')}
      </Link>
    </section>
  );
}
