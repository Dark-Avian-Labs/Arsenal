import { it, expect } from 'vitest';

import { rateGear } from './gearRating.ts';
import { type RerollableGear } from './gearReroll.ts';
import { hammerExample, initialPlan, simulate, nextRankTarget, destinations, availableTools } from './workshop.ts';
const piece: RerollableGear = {
  slot: 'bangle',
  prefix: 'ancient',
  set_key: 'cataclysm',
  main_stat: 'atkBonus',
  sub1_stat: 'critRate',
  sub1_value: 28,
  sub2_stat: 'critDmg',
  sub2_value: 37,
  sub3_stat: 'atkSpd',
  sub3_value: 40,
  sub4_stat: 'def',
  sub4_value: 178.5,
};
it('finds the next whole speed roll and only refines the chosen line', () => {
  const plan = { ...initialPlan(piece, 'advanced_refining_crystal'), stat: 'atkSpd' as const };
  expect(nextRankTarget(piece, 'atkSpd')).toBe(83);
  expect(rateGear(simulate(piece, { ...plan, rolls: { atkSpd: 82 } })).rank).toBe('SS');
  const after = simulate(piece, { ...plan, rolls: { atkSpd: 83, critRate: 9 } });
  expect(after).toEqual({ ...piece, sub3_value: 83 });
  expect(rateGear(after).rank).toBe('SSS');
  expect(piece.sub3_value).toBe(40);
});
it('independently previews worse and better hammer rolls', () => {
  expect(
    simulate(piece, { ...initialPlan(piece, 'advanced_recasting_hammer'), rolls: { critRate: 5, atkSpd: 95 } }),
  ).toEqual({ ...piece, sub1_value: 5, sub3_value: 95 });
});
it('preserves fill during transmutation and refuses duplicate stats', () => {
  const plan = { ...initialPlan(piece, 'transmutation_gem'), stat: 'def' as const };
  expect(simulate(piece, { ...plan, replacement: 'atk' })).toEqual({ ...piece, sub4_stat: 'atk', sub4_value: 330 });
  expect(simulate(piece, { ...plan, replacement: 'critRate' })).toEqual(piece);
});
it('restricts evolution to T1 and previews only the same side', () => {
  const source = { ...piece, set_key: 'night_terror' };
  expect(availableTools(piece)).not.toContain('evolution_gem');
  expect(destinations(source, 'primitive_spirit').map((s) => s.key)).toEqual(['ageless_wrath']);
  const sets = destinations(source, 'evolution_gem');
  expect(new Set(sets.map((s) => s.tier))).toEqual(new Set([2, 3]));
  expect(sets.every((s) => s.side === 'right')).toBe(true);
});

it('models two high wanted rolls for a hammer without changing the unwanted line', () => {
  const gear = { ...piece, sub1_value: 5, sub2_value: 6 };
  const rolls = hammerExample(gear, rateGear(gear).ruleName);
  expect(Object.keys(rolls)).toHaveLength(2);
  expect(rolls.def).toBeUndefined();
  expect(Object.values(rolls).every((v) => v >= 24.8)).toBe(true);
});
