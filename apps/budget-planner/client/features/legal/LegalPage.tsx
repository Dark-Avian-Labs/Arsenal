import { GlassCard } from '@dark-avian-labs/ui';
import { useTranslation } from 'react-i18next';

import { LEGAL_ENTITY_NAME, LEGAL_PAGE_URL } from '../../app/config';

export function LegalPage() {
  const { t } = useTranslation();
  window.location.replace(LEGAL_PAGE_URL);

  return (
    <div className="mx-auto max-w-5xl">
      <GlassCard className="p-8">
        <h1 className="text-foreground text-2xl font-semibold">{t('app.legal')}</h1>
        <p className="text-muted mt-3 text-sm" role="status" aria-live="polite">
          {t('legal.redirecting', { name: LEGAL_ENTITY_NAME })}
        </p>
      </GlassCard>
    </div>
  );
}
