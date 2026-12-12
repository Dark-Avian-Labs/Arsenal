import { AdminLogPanel, useAuth } from '@dark-avian-labs/ui';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';

import { APP_PATHS } from '../../app/paths';

export function AdminLogsPage() {
  const { t } = useTranslation();
  const { auth } = useAuth();
  const isAdmin = auth.status === 'authenticated' && auth.isAdmin;

  if (!isAdmin) {
    return (
      <section className="glass-shell p-6">
        <h1 className="mb-2 text-2xl font-semibold">{t('admin.title')}</h1>
        <p className="text-muted text-sm">{t('admin.accessRequired')}</p>
      </section>
    );
  }

  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-6">
      <section className="glass-shell flex flex-wrap items-center gap-3 p-6">
        <h1 className="mr-auto text-2xl font-semibold">{t('admin.title')}</h1>
        <Link to={APP_PATHS.epic7Admin} className="btn btn-secondary">
          {t('admin.epic7')}
        </Link>
        <Link to={APP_PATHS.warframeAdmin} className="btn btn-secondary">
          {t('admin.warframe')}
        </Link>
      </section>
      <AdminLogPanel />
    </div>
  );
}
