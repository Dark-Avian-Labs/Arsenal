import { AdminLogPanel } from '@dark-avian-labs/ui';

import { SentinelTabs } from '../shell/SentinelTabs';

export function LogsPage() {
  return (
    <div className="space-y-4">
      <SentinelTabs active="logs" />
      <h1 className="sr-only">Logs</h1>
      <AdminLogPanel hideTitle />
    </div>
  );
}
