import { describe, expect, it } from 'vitest';

import { autoSelectPlanPath, SHOW_ALL_PLANS_STATE } from './planSelection';

describe('autoSelectPlanPath', () => {
  it('stays on the overview when the user has no plans', () => {
    expect(autoSelectPlanPath([])).toBeNull();
  });

  it('selects the only plan directly', () => {
    expect(autoSelectPlanPath([{ id: 'abc' }])).toBe('/plan/abc');
  });

  it('keeps the overview when there are several plans', () => {
    expect(autoSelectPlanPath([{ id: 'abc' }, { id: 'def' }])).toBeNull();
  });

  it('keeps the overview when the user explicitly asked for all plans', () => {
    expect(autoSelectPlanPath([{ id: 'abc' }], SHOW_ALL_PLANS_STATE)).toBeNull();
  });

  it('ignores unrelated navigation state', () => {
    expect(autoSelectPlanPath([{ id: 'abc' }], null)).toBe('/plan/abc');
    expect(autoSelectPlanPath([{ id: 'abc' }], { showAllPlans: 'yes' })).toBe('/plan/abc');
    expect(autoSelectPlanPath([{ id: 'abc' }], { other: true })).toBe('/plan/abc');
  });
});
