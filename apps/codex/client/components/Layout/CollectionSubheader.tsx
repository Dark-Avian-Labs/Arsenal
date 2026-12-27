import { useLayoutEffect, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';

import { useLayoutSlots } from './useLayoutSlots';

export function CollectionSubheader({ children }: { children: ReactNode }) {
  const { subheaderTarget, setCollectionFill } = useLayoutSlots();

  useLayoutEffect(() => {
    if (!subheaderTarget) return undefined;
    setCollectionFill(true);
    return () => {
      setCollectionFill(false);
    };
  }, [setCollectionFill, subheaderTarget]);

  if (!subheaderTarget) return null;
  return createPortal(children, subheaderTarget);
}

export type Completion = 'all' | 'incomplete' | 'complete';

export function CollectionTools({
  complete,
  total,
  filter,
  onFilter,
  children,
  summary,
  disabled,
}: {
  complete: number;
  total: number;
  filter: Completion;
  onFilter: (filter: Completion) => void;
  children: ReactNode;
  summary?: ReactNode;
  disabled?: boolean;
}) {
  const { t } = useTranslation();
  const percent = total ? Math.round((100 * complete) / total) : 0;
  return (
    <>
      <div className="collection-progress">
        <strong>{t('collection.progress', { count: complete, total })}</strong>
        <progress value={complete} max={total || 1} aria-label={t('collection.complete')} />
        <span>{percent}%</span>
        {summary}
      </div>
      <div className="collection-tools">
        {children}
        <div className="completion-filter">
          {(['all', 'incomplete', 'complete'] as const).map((value) => (
            <button
              key={value}
              type="button"
              disabled={disabled}
              aria-pressed={filter === value}
              onClick={() => onFilter(value)}
            >
              {t('collection.' + value)}
            </button>
          ))}
        </div>
      </div>
    </>
  );
}
