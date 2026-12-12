import { planPath } from '../app/paths';
import type { PlanSummary } from './types';

/**
 * Navigation state set when the user explicitly asks for the plan overview (for example via
 * "All plans" in the plan switcher), so a single plan is not auto-selected again.
 */
export const SHOW_ALL_PLANS_STATE = { showAllPlans: true } as const;

function wantsAllPlans(locationState: unknown): boolean {
  return (
    typeof locationState === 'object' &&
    locationState !== null &&
    'showAllPlans' in locationState &&
    locationState.showAllPlans === true
  );
}

/**
 * Where the home page should send the user right away, or null to stay on the plan overview.
 * Only a user with exactly one plan (owned or shared) is redirected, unless they explicitly
 * navigated to the overview.
 */
export function autoSelectPlanPath(
  plans: readonly Pick<PlanSummary, 'id'>[],
  locationState?: unknown,
): string | null {
  const [onlyPlan, ...rest] = plans;
  if (!onlyPlan || rest.length > 0 || wantsAllPlans(locationState)) return null;
  return planPath(onlyPlan.id);
}
