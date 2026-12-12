import { useStaleBundlePrompt } from '../hooks/useStaleBundlePrompt';
import { useUiTranslation } from '../i18n/instance';

type StaleClientUpdateBannerProps = {
  appVersion: string;
};

export function StaleClientUpdateBanner({ appVersion }: StaleClientUpdateBannerProps) {
  const { t } = useUiTranslation();
  const bundleStale = useStaleBundlePrompt(appVersion);

  if (!bundleStale) {
    return null;
  }

  return (
    <div
      className="pointer-events-none fixed inset-x-4 bottom-[calc(1.25rem+env(safe-area-inset-bottom,0px))] z-[100] sm:inset-x-auto sm:right-6 sm:bottom-[calc(1.5rem+env(safe-area-inset-bottom,0px))]"
      role="status"
      aria-live="polite"
    >
      <div className="stale-update-glow pointer-events-auto ml-auto w-fit max-w-full">
        <div className="stale-update-banner flex items-center gap-3 p-2 pr-4">
          <button
            type="button"
            className="stale-update-cta shrink-0"
            onClick={() => {
              window.location.reload();
            }}
          >
            <span className="stale-update-cta__label">{t('staleUpdate.refresh')}</span>
          </button>
          <p className="text-foreground pr-1 text-sm font-medium tracking-tight">
            {t('staleUpdate.message')}
          </p>
        </div>
      </div>
    </div>
  );
}
