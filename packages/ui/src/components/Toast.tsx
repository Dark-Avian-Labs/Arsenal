import { useUiTranslation } from '../i18n/instance';

type ToastTone = 'success' | 'error' | 'warning';

export function Toast({
  message,
  tone = 'error',
  onDismiss,
}: {
  message: string | null;
  tone?: ToastTone;
  onDismiss?: () => void;
}) {
  const { t } = useUiTranslation();
  if (!message) return null;
  return (
    <div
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
