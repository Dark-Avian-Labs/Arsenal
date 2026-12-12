import { useTranslation } from 'react-i18next';

import { LEGAL_ENTITY_NAME, LEGAL_PAGE_URL } from '../../app/config';

export function LegalPage() {
  const { t } = useTranslation();
  window.location.replace(LEGAL_PAGE_URL);

  return (
    <section className="rounded-ui-lg mx-auto max-w-[900px] border border-[var(--color-glass-border)] bg-[var(--color-glass)] p-6">
      <h1 className="mb-3 text-2xl font-semibold">{t('layout.legal')}</h1>
      <p className="text-muted text-sm" role="status" aria-live="polite">
        {t('legal.redirecting')} {LEGAL_ENTITY_NAME}…
      </p>
    </section>
  );
}
