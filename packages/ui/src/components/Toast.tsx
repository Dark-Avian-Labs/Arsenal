import { useEffect, useRef } from 'react';

import { useUiTranslation } from '../i18n/instance';
import { toastTimer } from './toastTimer';

const duration = { success: 3000, info: 5000, warning: 8000, error: 0 };

export function Toast({
  message,
  tone = 'error',
  onDismiss,
}: {
  message: string | null;
  tone?: keyof typeof duration;
  onDismiss?: () => void;
}) {
  const { t } = useUiTranslation();
  const ref = useRef<HTMLDivElement>(null);
  const dismiss = useRef(onDismiss);
  useEffect(() => {
    dismiss.current = onDismiss;
  }, [onDismiss]);
  const timed = Boolean(onDismiss && duration[tone]);
  useEffect(() => {
    const el = ref.current;
    if (!el || !timed) return;
    const pause = toastTimer(duration[tone], () => dismiss.current?.());
    const update = () => pause(document.hidden || el.matches(':hover, :focus-within'));
    el.addEventListener('mouseenter', update);
    el.addEventListener('mouseleave', update);
    el.addEventListener('focusin', update);
    el.addEventListener('focusout', update);
    document.addEventListener('visibilitychange', update);
    update();
    return () => {
      pause(true);
      el.removeEventListener('mouseenter', update);
      el.removeEventListener('mouseleave', update);
      el.removeEventListener('focusin', update);
      el.removeEventListener('focusout', update);
      document.removeEventListener('visibilitychange', update);
    };
  }, [message, tone, timed]);
  if (!message) return null;
  return (
    <div
      ref={ref}
      className="toast-pill"
      data-tone={tone}
      data-interactive={onDismiss ? '' : undefined}
      role={tone === 'error' ? 'alert' : 'status'}
      aria-live={tone === 'error' ? 'assertive' : 'polite'}
    >
      <span>{message}</span>
      {onDismiss ? (
        <button
          type="button"
          className="toast-dismiss"
          aria-label={t('common.dismiss')}
          onClick={onDismiss}
        >
          ×
        </button>
      ) : null}
    </div>
  );
}
