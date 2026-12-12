import { useAuth } from '@clerk/react';
import { SelectDropdown } from '@dark-avian-labs/ui';
import { apiJson } from '@dark-avian-labs/ui';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useLocation, useNavigate } from 'react-router';

import { APP_PATHS, planPath } from '../../app/paths';
import { SHOW_ALL_PLANS_STATE } from '../../lib/planSelection';
import type { PlanSummary } from '../../lib/types';

export const PLANS_CHANGED_EVENT = 'budgetplanner:plans-changed';

export function PlanSwitcher() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const { isLoaded, isSignedIn } = useAuth();
  const [plans, setPlans] = useState<PlanSummary[]>([]);
  const [open, setOpen] = useState(false);

  const currentPlanId = /^\/plan\/([^/]+)/.exec(location.pathname)?.[1] ?? '';

  useEffect(() => {
    if (!isLoaded || !isSignedIn) return;
    const load = () =>
      void apiJson<{ plans: PlanSummary[] }>('/api/plans')
        .then((data) => setPlans(data.plans))
        .catch(() => {
          setPlans([]);
        });
    load();
    window.addEventListener(PLANS_CHANGED_EVENT, load);
    return () => window.removeEventListener(PLANS_CHANGED_EVENT, load);
  }, [isLoaded, isSignedIn]);

  if (!isLoaded || !isSignedIn || plans.length === 0) return null;

  return (
    <SelectDropdown
      value={currentPlanId}
      options={[
        { value: '', label: t('plan.allPlans') },
        ...plans.map((plan) => ({ value: plan.id, label: plan.name })),
      ]}
      onChange={(value) => {
        if (!value) navigate(APP_PATHS.home, { state: SHOW_ALL_PLANS_STATE });
        else navigate(planPath(value));
      }}
      open={open}
      onOpenChange={setOpen}
      buttonAriaLabel={t('plan.switchPlan')}
      className="w-28 sm:w-52"
    />
  );
}
