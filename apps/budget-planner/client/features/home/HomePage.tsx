import { useAuth } from '@clerk/react';
import { Button, Input, MaterialSymbol } from '@dark-avian-labs/ui';
import { apiJson } from '@dark-avian-labs/ui';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, Navigate, useLocation, useNavigate } from 'react-router';

import { CURRENCIES } from '../../../shared/currencies';
import { planPath } from '../../app/paths';
import { PLANS_CHANGED_EVENT } from '../../components/Layout/PlanSwitcher';
import { FormSelect } from '../../components/ui/FormSelect';
import { HomeSkeleton } from '../../components/ui/skeletons';
import { RequireAuth } from '../../features/auth/RequireAuth';
import { apiErrorMessage } from '../../lib/apiError';
import { autoSelectPlanPath } from '../../lib/planSelection';
import type { Me, PlanSummary } from '../../lib/types';

function HomeInner() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const { isLoaded, isSignedIn } = useAuth();
  const [plans, setPlans] = useState<PlanSummary[]>([]);
  const [me, setMe] = useState<Me | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [name, setName] = useState(() => t('plan.defaultName'));
  const [currency, setCurrency] = useState('EUR');
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    if (!isLoaded || !isSignedIn) return;
    void (async () => {
      try {
        const data = await apiJson<{
          plans: PlanSummary[];
          me: Me;
          defaultPlanId: string | null;
        }>('/api/plans');
        setPlans(data.plans);
        setMe(data.me);
      } catch (err) {
        setError(apiErrorMessage(err, 'errors.loadFailed'));
      } finally {
        setLoading(false);
      }
    })();
  }, [isLoaded, isSignedIn]);

  async function createPlan() {
    setCreating(true);
    setError(null);
    try {
      const result = await apiJson<{ plan: { id: string } }>('/api/plans', {
        method: 'POST',
        body: JSON.stringify({ name, currency }),
      });
      window.dispatchEvent(new Event(PLANS_CHANGED_EVENT));
      // The first plan replaces the home entry, so Back does not land on a page that redirects here.
      navigate(planPath(result.plan.id), { replace: plans.length === 0 });
    } catch (err) {
      setError(apiErrorMessage(err, 'errors.createFailed'));
    } finally {
      setCreating(false);
    }
  }

  const autoSelectedPath = loading ? null : autoSelectPlanPath(plans, location.state);
  if (autoSelectedPath) return <Navigate to={autoSelectedPath} replace />;

  return (
    <div className="flex flex-col gap-6 py-4">
      {error ? <p className="text-danger text-sm">{error}</p> : null}

      {loading ? <HomeSkeleton label={t('app.loading')} /> : null}

      {!loading && plans.length > 0 ? (
        <section className="flex flex-col gap-2">
          <h2 className="text-muted text-sm font-medium">{t('app.plans')}</h2>
          <ul className="glass-surface divide-glass-divider divide-y overflow-hidden">
            {plans.map((plan) => (
              <li key={plan.id}>
                <Link
                  to={planPath(plan.id)}
                  className="hover:bg-glass-hover flex items-center justify-between gap-3 px-4 py-3"
                >
                  <span className="font-medium">{plan.name}</span>
                  <span className="text-muted flex items-center gap-2 text-xs">
                    {me?.defaultPlanId === plan.id ? (
                      <MaterialSymbol name="star" filled className="text-[1rem]" />
                    ) : null}
                    {plan.currency}
                    <MaterialSymbol name="chevron_right" />
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {!loading ? (
        <section className="glass-surface flex flex-col gap-3 p-4">
          <h2 className="font-semibold">{t('plan.createPlan')}</h2>
          <label className="form-group">
            <span>{t('plan.planName')}</span>
            <Input value={name} onChange={(e) => setName(e.target.value)} />
          </label>
          <FormSelect
            label={t('plan.currency')}
            value={currency}
            options={CURRENCIES.map((code) => ({ value: code, label: code }))}
            onChange={setCurrency}
          />
          <Button variant="accent" disabled={creating} onClick={() => void createPlan()}>
            {t('plan.createPlan')}
          </Button>
        </section>
      ) : null}
    </div>
  );
}

export function HomePage() {
  return (
    <RequireAuth>
      <HomeInner />
    </RequireAuth>
  );
}
