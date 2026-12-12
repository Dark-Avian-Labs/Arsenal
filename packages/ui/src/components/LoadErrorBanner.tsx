import { useUiTranslation } from '../i18n/instance';

export function LoadErrorBanner({ message, onRetry }: { message: string; onRetry?: () => void }) {
  const { t } = useUiTranslation();
  return (
    <div className="error-msg flex items-center justify-between gap-3" role="alert">
      <span>{message}</span>
      {onRetry ? (
        <button type="button" className="btn btn-secondary" onClick={onRetry}>
          {t('common.retry')}
        </button>
      ) : null}
    </div>
  );
}
