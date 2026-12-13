import { useEffect, useState, type PropsWithChildren } from 'react';

import { useUiTranslation } from '../i18n/instance';

export const SKELETON_DELAY_MS = 200;

// ponytail: one clock so a suspense fallback and the page that replaces it share the wait.
// The 50ms grace covers the commit between those two mounts. Two skeletons on screen share it.
let shownAt: number | null = null;
let holders = 0;
let releaseTimer: ReturnType<typeof setTimeout> | null = null;

function now(): number {
  return typeof performance !== 'undefined' ? performance.now() : Date.now();
}

export function PageSkeleton({
  label,
  className,
  children,
  delayMs = SKELETON_DELAY_MS,
}: PropsWithChildren<{
  label?: string;
  className?: string;
  delayMs?: number;
}>) {
  const { t } = useUiTranslation();
  const [visible, setVisible] = useState(() => shownAt != null && now() - shownAt >= delayMs);

  useEffect(() => {
    if (releaseTimer != null) {
      clearTimeout(releaseTimer);
      releaseTimer = null;
    }
    holders += 1;
    if (shownAt == null) shownAt = now();
    const wait = Math.max(0, delayMs - (now() - shownAt));
    const showTimer = window.setTimeout(() => setVisible(true), wait);
    return () => {
      window.clearTimeout(showTimer);
      holders -= 1;
      if (holders === 0) {
        releaseTimer = setTimeout(() => {
          releaseTimer = null;
          if (holders === 0) shownAt = null;
        }, 50);
      }
    };
  }, [delayMs]);

  if (!visible) return null;

  return (
    <div className="page-skeleton" role="status" aria-live="polite" aria-busy="true">
      <span className="sr-only">{label ?? t('common.loading')}</span>
      {className ? <div className={className}>{children}</div> : children}
    </div>
  );
}

export function Bone({ className }: { className?: string }) {
  return <div className={className ? `skel-bone ${className}` : 'skel-bone'} aria-hidden="true" />;
}

export function Bones({ count, className }: { count: number; className: string }) {
  return (
    <>
      {Array.from({ length: count }, (_, index) => (
        <Bone key={index} className={className} />
      ))}
    </>
  );
}
