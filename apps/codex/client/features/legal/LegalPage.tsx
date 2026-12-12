import { useEffect } from 'react';

import { LEGAL_PAGE_URL } from '../../app/config';

export function LegalPage() {
  useEffect(() => {
    window.location.replace(LEGAL_PAGE_URL);
  }, []);

  return (
    <section className="glass-shell mx-auto max-w-[900px] p-6">
      <h1 className="mb-3 text-2xl font-semibold">Legal</h1>
      <p className="text-muted text-sm" role="status" aria-live="polite">
        Redirecting to legal information…
      </p>
    </section>
  );
}
