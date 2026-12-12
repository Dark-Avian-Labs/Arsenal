import { AdminLogPanel } from '@dark-avian-labs/ui';

import { ArtifactSlotsAdminTool } from '../Admin/ArtifactSlotsAdminTool';

export function AdminPage() {
  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-6">
      <div className="glass-shell p-6">
        <h1 className="text-foreground text-2xl font-bold">Admin Panel</h1>
        <p className="text-muted mt-1 text-sm">Artifact slot tools.</p>
      </div>
      <ArtifactSlotsAdminTool />
      <AdminLogPanel />
    </div>
  );
}
