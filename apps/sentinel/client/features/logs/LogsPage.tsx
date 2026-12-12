import { AdminLogPanel } from '@dark-avian-labs/ui';
import { useTranslation } from 'react-i18next';

import { SentinelTabs } from '../shell/SentinelTabs';

export function LogsPage() {
  const { t } = useTranslation();
  return (
    <div className="space-y-4">
      <SentinelTabs active="logs" />
      <h1 className="sr-only">{t('logs.title')}</h1>
      <AdminLogPanel hideTitle />
    </div>
  );
}
