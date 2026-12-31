import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';

import { APP_PATHS } from '../../app/paths';

type SentinelTab = 'history' | 'fleet' | 'forgejo' | 'logs' | 'app';

type SentinelTabsProps = {
  active: SentinelTab;
  appLabel?: string;
  trailing?: ReactNode;
};

function TabLink({ to, label, active }: { to: string; label: string; active: boolean }): ReactNode {
  if (active) {
    return (
      <button type="button" className="tab active" role="tab" aria-selected="true">
        {label}
      </button>
    );
  }
  return (
    <Link to={to} className="tab no-underline" role="tab" aria-selected="false">
      {label}
    </Link>
  );
}

export function SentinelTabs({ active, appLabel, trailing }: SentinelTabsProps) {
  const { t } = useTranslation();
  return (
    <div className="tabs glass-shell sentinel-tabs items-center">
      <div className="flex min-w-0 flex-wrap gap-1" role="tablist" aria-label="Sentinel">
        <TabLink to={APP_PATHS.home} label={t('tabs.fleet')} active={active === 'fleet'} />
        <TabLink to={APP_PATHS.history} label={t('tabs.history')} active={active === 'history'} />
        <TabLink to={APP_PATHS.forgejo} label={t('tabs.forgejo')} active={active === 'forgejo'} />
        <TabLink to={APP_PATHS.logs} label={t('tabs.logs')} active={active === 'logs'} />
        {active === 'app' ? (
          <button
            type="button"
            className="tab active max-w-[16rem] truncate"
            role="tab"
            aria-selected="true"
          >
            {appLabel || t('tabs.app')}
          </button>
        ) : null}
      </div>
      {trailing}
    </div>
  );
}
