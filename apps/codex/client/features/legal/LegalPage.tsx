import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';

import { LEGAL_PAGE_URL } from '../../app/config';

export function LegalPage() {
  const { t } = useTranslation();
  useEffect(() => {
    window.location.replace(LEGAL_PAGE_URL);
  }, []);

  return (
    <section className="glass-shell mx-auto max-w-[900px] p-6">
      <h1 className="mb-3 text-2xl font-semibold">{t('legal.title')}</h1>
      <p className="text-muted text-sm" role="status" aria-live="polite">
        {t('legal.redirecting')}
      </p>
    </section>
  );
}
