import { AdminLogPanel } from '@dark-avian-labs/ui';

import { ArtifactSlotsAdminTool } from '../Admin/ArtifactSlotsAdminTool';

export function AdminPage() {
  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-6">
      <section className="glass-shell p-6">
        <h1 className="text-2xl font-semibold">Admin</h1>
        <p className="text-muted mt-1 text-sm">Manage game data and review recent activity.</p>
      </section>
      <ArtifactSlotsAdminTool />
      <AdminLogPanel />
    </div>
  );
}
