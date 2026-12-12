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
  const title =
    state === 'include'
      ? t('filter.include', { label })
      : state === 'exclude'
        ? t('filter.exclude', { label })
        : label;
  const ariaLabel =
    state === 'include'
      ? t('filter.showingOnly', { label })
      : state === 'exclude'
        ? t('filter.hiding', { label })
        : t('filter.by', { label });
  let className = 'filter-icon';
  if (state === 'include') {
    className = 'filter-icon active';
  } else if (state === 'exclude') {
    className = 'filter-icon exclude';
  }

  return (
    <button
      type="button"
      className={className}
      title={title}
      aria-pressed={state !== 'off'}
      aria-label={ariaLabel}
      onClick={onClick}
    >
      {children}
    </button>
  );
}
