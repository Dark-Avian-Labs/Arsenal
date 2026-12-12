import { AdminLogPanel, useAuth } from '@dark-avian-labs/ui';
import { Link } from 'react-router';

import { APP_PATHS } from '../../app/paths';

export function AdminLogsPage() {
  const { auth } = useAuth();
  const isAdmin = auth.status === 'authenticated' && auth.isAdmin;

  if (!isAdmin) {
    return (
      <section className="glass-shell p-6">
        <h1 className="mb-2 text-2xl font-semibold">Admin</h1>
        <p className="text-muted text-sm">Admin access is required.</p>
      </section>
    );
  }

  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-6">
      <section className="glass-shell flex flex-wrap items-center gap-3 p-6">
        <h1 className="mr-auto text-2xl font-semibold">Admin</h1>
        <Link to={APP_PATHS.epic7Admin} className="btn btn-secondary btn-sm">
          Epic Seven
        </Link>
        <Link to={APP_PATHS.warframeAdmin} className="btn btn-secondary btn-sm">
          Warframe
        </Link>
      </section>
      <AdminLogPanel />
    </div>
  );
}
