import { apiFetch } from '@dark-avian-labs/ui';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';

import { buildLoadoutPath } from '../../app/paths';

type LoadoutRow = {
  id: string;
  name: string;
  owner_username: string | null;
  is_own: boolean;
};

export function BuildLoadoutsPanel({ buildId, editing }: { buildId: string; editing: boolean }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [loadouts, setLoadouts] = useState<LoadoutRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    void (async () => {
      try {
        const res = await apiFetch(`/api/builds/${buildId}/loadouts`);
        if (!res.ok) {
          throw new Error(t('loadouts.listLoadFailed'));
        }
        const body = (await res.json()) as { loadouts?: LoadoutRow[] };
        if (!alive) return;
        setLoadouts(Array.isArray(body.loadouts) ? body.loadouts : []);
        setError(null);
      } catch (e) {
        if (!alive) return;
        setError(e instanceof Error ? e.message : t('loadouts.listLoadFailed'));
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, [buildId]);

  if (loading) return null;
  if (!error && loadouts.length === 0) return null;

  if (editing)
    return (
      <p className="text-muted pt-3 text-xs">
        {error || (
          <>
            <strong>{t('library.affects')}</strong> · {loadouts.map((l) => l.name).join(', ')} ·{' '}
            {t('builder.saveAsCopyHint')}
          </>
        )}
      </p>
    );
  return (
    <div className="glass-shell p-4">
      <h3 className="text-foreground mb-3 text-sm font-semibold">{t('loadouts.title')}</h3>
      {error ? <p className="text-danger text-sm">{error}</p> : null}
      <ul className="space-y-2">
        {loadouts.map((l) => (
          <li key={l.id}>
            <button
              type="button"
              onClick={() => navigate(buildLoadoutPath(l.id))}
              className="border-glass-border bg-glass/35 hover:border-glass-border-hover hover:bg-glass-hover rounded-ui-lg w-full border px-[var(--pad-menu-x)] py-[var(--pad-menu-y)] text-left text-sm transition-[background-color,border-color] duration-200"
            >
              <span className="text-foreground font-medium">{l.name}</span>
              {l.owner_username ? (
                <span className="text-muted ml-2 text-xs">({l.owner_username})</span>
              ) : null}
              {l.is_own ? (
                <span className="text-accent ml-2 text-xs font-semibold">{t('catalog.yours')}</span>
              ) : null}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
