import { AdminLogPanel } from '@dark-avian-labs/ui';

export function AdminPage() {
  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-6">
      <section className="glass-shell p-6">
        <h1 className="text-2xl font-semibold">Admin</h1>
        <p className="text-muted mt-1 text-sm">Recent activity and background runs.</p>
      </section>
      <AdminLogPanel />
    </div>
  );
}
