import type { FilterTriState } from '@dark-avian-labs/wor-assets/triFilter';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

type FilterIconButtonProps = {
  state: FilterTriState;
  label: string;
  onClick: () => void;
  children: ReactNode;
};

export function FilterIconButton({ state, label, onClick, children }: FilterIconButtonProps) {
  const { t } = useTranslation();
  let className = 'filter-icon';
  if (state === 'include') className = 'filter-icon active';
  else if (state === 'exclude') className = 'filter-icon exclude';

  return (
    <button
      type="button"
      className={className}
      title={state === 'off' ? label : `${label} (${t(`filters.state.${state}`)})`}
      aria-pressed={state !== 'off'}
      aria-label={label}
      onClick={onClick}
    >
      {children}
    </button>
  );
}
