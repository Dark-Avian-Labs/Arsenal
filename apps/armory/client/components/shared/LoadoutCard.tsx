import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';

import { EquipmentThumb } from './EquipmentThumb';

export function LoadoutCard({
  name,
  to,
  members,
  meta,
  children,
}: {
  name: string;
  to: string;
  members: { id: string | number; equipment_name: string; equipment_image?: string }[];
  meta: ReactNode;
  children?: ReactNode;
}) {
  const { t } = useTranslation();
  return (
    <article className="explore-kit rounded-ui border-glass-border relative flex min-w-0 flex-col overflow-hidden border">
      <div className="flex items-center justify-evenly gap-1 p-3">
        {members.slice(0, 4).map((b) => (
          <EquipmentThumb key={b.id} build={b} />
        ))}
        {!members.length && <p className="text-muted text-sm">{t('loadouts.noBuilds')}</p>}
      </div>
      <div className="flex flex-1 flex-col p-4">
        <Link className="explore-link text-lg font-semibold" to={to}>
          {name}
        </Link>
        <div className="text-muted text-xs">{meta}</div>
        {!!members.length && (
          <p className="text-muted mt-2 text-sm break-words">
            {members.map((b) => b.equipment_name).join(' · ')}
          </p>
        )}
        {children}
      </div>
    </article>
  );
}
