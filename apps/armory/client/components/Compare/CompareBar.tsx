import { MaterialSymbol } from '@dark-avian-labs/ui';
import { lazy, Suspense, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { useCompare } from '../../context/CompareContext';
import { LazySuspenseFallback } from '../ui/LazySuspenseFallback';

const CompareModal = lazy(() =>
  import('./CompareModal').then((m) => ({ default: m.CompareModal })),
);

function formatDps(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1000) return `${(n / 1000).toFixed(1)}k`;
  return n.toFixed(0);
}

export function CompareBar() {
  const { t } = useTranslation();
  const { snapshots, removeSnapshot, clearAll } = useCompare();
  const [showModal, setShowModal] = useState(false);

  if (snapshots.length === 0) return null;

  return (
    <>
      <div className="border-glass-border bg-surface/95 animate-slide-up fixed inset-x-0 bottom-0 z-[200] border-t pr-[env(safe-area-inset-right)] pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)] backdrop-blur-md">
        <div className="mx-auto flex max-w-[2000px] items-center gap-4 px-6 py-3">
          <span className="text-muted shrink-0 text-xs font-semibold tracking-wider uppercase">
            {t('compare.title')}
          </span>

          <div className="flex flex-1 items-center gap-3">
            {snapshots.map((snap) => (
              <div
                key={snap.id}
                className="border-glass-border bg-surface-modal rounded-ui flex items-center gap-[var(--gap-icon)] border px-[var(--pad-menu-x)] py-[var(--pad-menu-y)]"
              >
                {snap.weaponImage && (
                  <img
                    src={`/images${snap.weaponImage}`}
                    alt={snap.weaponName}
                    className="rounded-ui-sm h-8 w-8 object-cover"
                    onError={(e) => {
                      (e.target as HTMLImageElement).style.display = 'none';
                    }}
                  />
                )}
                <div className="min-w-0">
                  <div className="text-foreground max-w-[140px] truncate text-xs font-medium">
                    {snap.label}
                  </div>
                  <div className="text-muted text-[10px]">
                    {snap.weaponName} ·{' '}
                    <span className="text-accent">{formatDps(snap.calc.burstDps)} DPS</span>
                  </div>
                </div>
                <button
                  type="button"
                  className="text-muted hover:text-danger rounded-ui-sm ml-1 shrink-0 p-0.5 transition-colors"
                  onClick={() => removeSnapshot(snap.id)}
                  title={t('compare.remove')}
                  aria-label={t('compare.remove')}
                >
                  <MaterialSymbol name="close" className="leading-none" style={{ fontSize: 14 }} />
                </button>
              </div>
            ))}

            {Array.from({ length: 3 - snapshots.length }).map((_, i) => (
              <div
                key={`empty-${i}`}
                className="border-glass-border/50 rounded-ui flex h-[52px] w-32 items-center justify-center border border-dashed"
              >
                <span className="text-muted/40 text-[10px]">{t('common.empty')}</span>
              </div>
            ))}
          </div>

          <div className="flex shrink-0 items-center gap-2">
            {snapshots.length >= 2 && (
              <button className="btn btn-accent text-sm" onClick={() => setShowModal(true)}>
                {t('compare.title')} {snapshots.length}
              </button>
            )}
            <button
              className="text-muted hover:text-danger text-xs transition-colors"
              onClick={clearAll}
            >
              {t('compare.clearAll')}
            </button>
          </div>
        </div>
      </div>

      {showModal ? (
        <Suspense fallback={<LazySuspenseFallback />}>
          <CompareModal onClose={() => setShowModal(false)} />
        </Suspense>
      ) : null}
    </>
  );
}
