import { memo } from 'react';
import { useTranslation } from 'react-i18next';

type SaveToast = { tone: 'success' | 'error'; message: string };

type ModBuilderToastsProps = {
  saveToast: SaveToast | null;
  compareToast: boolean;
  compareCount: number;
  rivenToastMessage: string | null;
  pipToastMessage: string | null;
};

export const ModBuilderToasts = memo(function ModBuilderToasts({
  saveToast,
  compareToast,
  compareCount,
  rivenToastMessage,
  pipToastMessage,
}: ModBuilderToastsProps) {
  const { t } = useTranslation();
  return (
    <>
      {saveToast ? (
        <div
          className="toast-pill"
          data-tone={saveToast.tone}
          role={saveToast.tone === 'error' ? 'alert' : 'status'}
          aria-live={saveToast.tone === 'error' ? 'assertive' : 'polite'}
        >
          {saveToast.message}
        </div>
      ) : null}
      {compareToast ? (
        <div className="toast-pill" role="status" aria-live="polite">
          {t('compare.added')}
          {compareCount}/3)
        </div>
      ) : null}
      {rivenToastMessage ? (
        <div className="toast-pill" data-tone="warning" role="status" aria-live="polite">
          {rivenToastMessage}
        </div>
      ) : null}
      {pipToastMessage ? (
        <div className="toast-pill" data-tone="warning" role="status" aria-live="polite">
          {pipToastMessage}
        </div>
      ) : null}
    </>
  );
});
