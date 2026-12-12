import { AdminLogPanel } from '@dark-avian-labs/ui';
import { useTranslation } from 'react-i18next';

import { ArtifactSlotsAdminTool } from '../Admin/ArtifactSlotsAdminTool';

export function AdminPage() {
  const { t } = useTranslation();
  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-6">
      <section className="glass-shell p-6">
        <h1 className="text-2xl font-semibold">{t('admin.title')}</h1>
        <p className="text-muted mt-1 text-sm">{t('admin.subtitle')}</p>
      </section>
      <ArtifactSlotsAdminTool />
      <AdminLogPanel />
    </div>
  );
}
