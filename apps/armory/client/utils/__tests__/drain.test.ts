import { describe, it, expect } from 'vitest';

import { calculateEffectiveDrain, calculateTotalCapacity, polarityMatchForUi } from '../drain';

type DrainArgs = Parameters<typeof calculateEffectiveDrain>;

describe('calculateEffectiveDrain', () => {
  it.each<{ label: string; args: DrainArgs; expected: number }>([
    {
      label: 'general: base drain + rank with no polarity',
      args: [4, 5, 5, undefined, 'AP_ATTACK', 'general'],
      expected: 9,
    },
    {
      label: 'general: matching polarity halves drain (rounded up)',
      args: [4, 5, 5, 'AP_ATTACK', 'AP_ATTACK', 'general'],
      expected: 5,
    },
    {
      label: 'general: matching polarity at rank 0',
      args: [6, 0, 5, 'AP_ATTACK', 'AP_ATTACK', 'general'],
      expected: 3,
    },
    {
      label: 'general: mismatched polarity adds 25%',
      args: [4, 5, 5, 'AP_DEFENSE', 'AP_ATTACK', 'general'],
      expected: 11,
    },
    { label: 'general: zero rank without polarities', args: [7, 0, 5, undefined, undefined, 'general'], expected: 7 },
    {
      label: 'riven: base_drain is the max-rank total',
      args: [18, 8, 8, undefined, 'AP_ATTACK', 'general', true],
      expected: 18,
    },
    {
      label: 'riven: scales linearly down to rank 0',
      args: [18, 0, 8, undefined, 'AP_ATTACK', 'general', true],
      expected: 2,
    },
    {
      label: 'riven: matching polarity at mid rank',
      args: [18, 4, 8, 'AP_ATTACK', 'AP_ATTACK', 'general', true],
      expected: 5,
    },
    {
      label: 'aura: negative drain adds capacity with no polarity',
      args: [-7, 0, 5, undefined, 'AP_ATTACK', 'aura'],
      expected: -7,
    },
    {
      label: 'aura: matching polarity doubles the bonus',
      args: [-7, 0, 5, 'AP_ATTACK', 'AP_ATTACK', 'aura'],
      expected: -14,
    },
    {
      label: 'aura: mismatched polarity cuts the bonus by 25%',
      args: [-7, 0, 5, 'AP_DEFENSE', 'AP_ATTACK', 'aura'],
      expected: -5,
    },
    { label: 'aura: rank increases the bonus', args: [-7, 5, 5, undefined, 'AP_ATTACK', 'aura'], expected: -12 },
    {
      label: 'aura: matching polarity doubles the max-rank bonus',
      args: [-7, 5, 5, 'AP_ATTACK', 'AP_ATTACK', 'aura'],
      expected: -24,
    },
    {
      label: 'stance: adds capacity like an aura',
      args: [-5, 0, 3, 'AP_ATTACK', 'AP_ATTACK', 'stance'],
      expected: -10,
    },
    {
      label: 'universal slot + regular mod halves drain',
      args: [4, 5, 5, 'AP_ANY', 'AP_ATTACK', 'general'],
      expected: 5,
    },
    {
      label: 'regular slot + universal mod halves drain',
      args: [4, 5, 5, 'AP_DEFENSE', 'AP_ANY', 'general'],
      expected: 5,
    },
    {
      label: 'universal slot + universal mod halves drain',
      args: [4, 5, 5, 'AP_ANY', 'AP_ANY', 'general'],
      expected: 5,
    },
    { label: 'universal aura slot doubles the bonus', args: [-7, 0, 5, 'AP_ANY', 'AP_ATTACK', 'aura'], expected: -14 },
    { label: 'universal slot + Umbra mod is neutral', args: [4, 5, 5, 'AP_ANY', 'AP_UMBRA', 'general'], expected: 9 },
    { label: 'Umbra slot + universal mod is neutral', args: [4, 5, 5, 'AP_UMBRA', 'AP_ANY', 'general'], expected: 9 },
    {
      label: 'universal aura slot + Umbra mod is neutral',
      args: [-7, 0, 5, 'AP_ANY', 'AP_UMBRA', 'aura'],
      expected: -7,
    },
  ])('$label', ({ args, expected }) => {
    expect(calculateEffectiveDrain(...args)).toBe(expected);
  });
});

describe('polarityMatchForUi', () => {
  type MatchArgs = Parameters<typeof polarityMatchForUi>;
  it.each<{ args: MatchArgs; expected: ReturnType<typeof polarityMatchForUi> }>([
    { args: [undefined, 'AP_ATTACK'], expected: undefined },
    { args: ['AP_ANY', undefined], expected: undefined },
    { args: ['AP_ATTACK', 'AP_ATTACK'], expected: 'match' },
    { args: ['AP_DEFENSE', 'AP_DEFENSE'], expected: 'match' },
    { args: ['AP_ANY', 'AP_ATTACK'], expected: 'match' },
    { args: ['AP_DEFENSE', 'AP_ANY'], expected: 'match' },
    { args: ['AP_DEFENSE', 'AP_ATTACK'], expected: 'mismatch' },
    { args: ['AP_ANY', 'AP_UMBRA'], expected: undefined },
    { args: ['AP_UMBRA', 'AP_ANY'], expected: undefined },
  ])('slot $args.0 + mod $args.1 -> $expected', ({ args, expected }) => {
    expect(polarityMatchForUi(...args)).toBe(expected);
  });
});

describe('calculateTotalCapacity', () => {
  it('returns base capacity with no mods', () => {
    const result = calculateTotalCapacity([], 30, false);
    expect(result.remaining).toBe(30);
    expect(result.totalDrain).toBe(0);
    expect(result.capacityBonus).toBe(0);
  });

  it('doubles base capacity with reactor', () => {
    const result = calculateTotalCapacity([], 30, true);
    expect(result.remaining).toBe(60);
    expect(result.baseCapacity).toBe(60);
  });

  it('accounts for aura capacity bonus and mod drain', () => {
    const result = calculateTotalCapacity(
      [
        {
          index: 0,
          type: 'aura',
          polarity: 'AP_ATTACK',
          mod: {
            unique_name: 'a',
            name: 'Aura',
            base_drain: -7,
            fusion_limit: 5,
            polarity: 'AP_ATTACK',
          },
          rank: 5,
        },
        {
          index: 1,
          type: 'general',
          mod: {
            unique_name: 'b',
            name: 'Mod',
            base_drain: 4,
            fusion_limit: 5,
            polarity: 'AP_ATTACK',
          },
          rank: 5,
        },
      ],
      30,
      true,
    );
    expect(result.baseCapacity).toBe(60);
    expect(result.capacityBonus).toBe(24);
    expect(result.totalDrain).toBe(9);
    expect(result.remaining).toBe(75);
  });
});
