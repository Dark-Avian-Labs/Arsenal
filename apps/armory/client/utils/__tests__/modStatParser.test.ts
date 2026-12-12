import { describe, it, expect } from 'vitest';

import type { Mod, ModSlot } from '../../types/warframe';
import { parseModEffects, aggregateAllMods } from '../modStatParser';
import { RIVEN_MOD_UNIQUE } from '../riven';

function makeMod(descriptions: string[], overrides?: Partial<Mod>): Mod {
  return {
    unique_name: '/test',
    name: 'Test Mod',
    description: JSON.stringify(descriptions),
    fusion_limit: descriptions.length - 1,
    ...overrides,
  };
}

describe('parseModEffects', () => {
  describe('weapon stats', () => {
    it.each([
      {
        label: 'base damage',
        descriptions: ['+100% Damage', '+165% Damage'],
        rank: 1,
        stat: 'baseDamage',
        expected: 1.65,
      },
      {
        label: 'multishot',
        descriptions: ['+60% Multishot', '+90% Multishot'],
        rank: 1,
        stat: 'multishot',
        expected: 0.9,
      },
      { label: 'critical chance', descriptions: ['+150% Critical Chance'], rank: 0, stat: 'critChance', expected: 1.5 },
      { label: 'fire rate', descriptions: ['+30% Fire Rate'], rank: 0, stat: 'fireRate', expected: 0.3 },
      {
        label: 'attack speed into the fire rate key',
        descriptions: ['+30% Attack Speed'],
        rank: 0,
        stat: 'fireRate',
        expected: 0.3,
      },
      {
        label: 'elemental damage with color tags',
        descriptions: ['+90% <DT_FIRE_COLOR>Heat'],
        rank: 0,
        stat: 'heatDamage',
        expected: 0.9,
      },
    ] as const)('parses $label', ({ descriptions, rank, stat, expected }) => {
      expect(parseModEffects(makeMod([...descriptions]), rank)[stat]).toBeCloseTo(expected);
    });

    it('parses multi-line descriptions', () => {
      const mod = makeMod(['+60% Damage\n+60% Multishot']);
      const effects = parseModEffects(mod, 0);
      expect(effects.baseDamage).toBeCloseTo(0.6);
      expect(effects.multishot).toBeCloseTo(0.6);
    });

    it('parses riven faction damage as multiplier (xN Damage to …)', () => {
      const mod = makeMod(['x0.6 Damage to Corpus']);
      expect(parseModEffects(mod, 0).factionDamage).toBeCloseTo(-0.4);
    });
  });

  describe('warframe stats', () => {
    it('parses health with additional text (Archon mods)', () => {
      const mod = makeMod([
        '+100% Health\nStatus Effects from abilities that deal <DT_FIRE_COLOR>Heat Damage will be applied twice.',
      ]);
      expect(parseModEffects(mod, 0).health).toBeCloseTo(1.0);
    });

    it('parses Physique aura (Squad gains + Maximum Health)', () => {
      const mod = makeMod(
        [
          'Squad gains +3% Maximum Health',
          'Squad gains +7% Maximum Health',
          'Squad gains +10% Maximum Health',
          'Squad gains +13% Maximum Health',
          'Squad gains +17% Maximum Health',
          'Squad gains +20% Maximum Health',
        ],
        { name: 'Physique', fusion_limit: 5 },
      );
      expect(parseModEffects(mod, 5).health).toBeCloseTo(0.2);
    });

    it('ignores Equilibrium orb conversion (not max health/energy)', () => {
      const mod = makeMod(
        [
          'Health pickups give +10% Energy. Energy pickups give +10% Health.',
          'Health pickups give +110% Energy. Energy pickups give +110% Health.',
        ],
        { name: 'Equilibrium', fusion_limit: 10 },
      );
      const effects = parseModEffects(mod, 10);
      expect(effects.health).toBe(0);
      expect(effects.energy).toBe(0);
      expect(effects.healthFlat).toBe(0);
      expect(effects.energyFlat).toBe(0);
    });

    it('ignores Hunter Adrenaline damage conversion line', () => {
      const mod = makeMod(
        [
          'Convert +7.5% of Damage on Health to Energy. Without Shields, ally Overguard imitates Health.',
          'Convert +45% of Damage on Health to Energy. Without Shields, ally Overguard imitates Health.',
        ],
        { name: 'Hunter Adrenaline', fusion_limit: 5 },
      );
      const effects = parseModEffects(mod, 5);
      expect(effects.health).toBe(0);
      expect(effects.energy).toBe(0);
    });
  });

  it('clamps rank to available descriptions', () => {
    const mod = makeMod(['+10% Damage', '+20% Damage']);
    expect(parseModEffects(mod, 5).baseDamage).toBeCloseTo(0.2);
  });

  it('returns zeros for invalid description JSON', () => {
    const mod = makeMod([]);
    mod.description = 'not json';
    const effects = parseModEffects(mod, 0);
    expect(effects.baseDamage).toBe(0);
  });

  it('scales riven mod text by slot rank (stored max-rank values)', () => {
    const mod = makeMod(['+90% Damage'], {
      unique_name: RIVEN_MOD_UNIQUE,
      fusion_limit: 8,
    });
    expect(parseModEffects(mod, 0).baseDamage).toBeCloseTo(0.9 / 9);
    expect(parseModEffects(mod, 8).baseDamage).toBeCloseTo(0.9);
  });

  it('applies Umbral Vitality multiplier based on equipped count', () => {
    const mod = makeMod(['+100 Health', '+440 Health'], {
      name: 'Umbral Vitality',
      mod_set: '/Lotus/Upgrades/ModSets/Umbra/UmbraModSet',
      fusion_limit: 1,
    });
    expect(parseModEffects(mod, 1, { umbraSetEquippedCount: 1 }).healthFlat).toBeCloseTo(440);
    expect(parseModEffects(mod, 1, { umbraSetEquippedCount: 2 }).healthFlat).toBeCloseTo(440 * 1.3);
    expect(parseModEffects(mod, 1, { umbraSetEquippedCount: 3 }).healthFlat).toBeCloseTo(440 * 1.8);
  });

  it('applies Umbral Intensify multiplier correctly', () => {
    const mod = makeMod(['+11% Ability Strength', '+44% Ability Strength'], {
      name: 'Umbral Intensify',
      mod_set: 'UmbraModSet',
      fusion_limit: 1,
    });
    expect(parseModEffects(mod, 1, { umbraSetEquippedCount: 1 }).abilityStrength).toBeCloseTo(0.44);
    expect(parseModEffects(mod, 1, { umbraSetEquippedCount: 2 }).abilityStrength).toBeCloseTo(0.44 * 1.25);
    expect(parseModEffects(mod, 1, { umbraSetEquippedCount: 3 }).abilityStrength).toBeCloseTo(0.44 * 1.75);
  });

  it('applies Umbral multiplier at non-max rank too', () => {
    const mod = makeMod(['+100 Health', '+440 Health'], {
      name: 'Umbral Vitality',
      mod_set: 'UmbraModSet',
      fusion_limit: 1,
    });
    expect(parseModEffects(mod, 0, { umbraSetEquippedCount: 3 }).healthFlat).toBeCloseTo(100 * 1.8);
  });

  it('handles empty descriptions, out-of-range rank, and slots omitting rank without throwing', () => {
    const emptyDesc = makeMod([], { description: '', fusion_limit: 5 });
    expect(parseModEffects(emptyDesc, 0).baseDamage).toBe(0);

    const badRank = makeMod(['+10% Damage'], { fusion_limit: 0 });
    expect(() => parseModEffects(badRank, 99)).not.toThrow();

    expect(() =>
      aggregateAllMods([{ index: 0, type: 'general', mod: makeMod(['+100% Health'], { fusion_limit: 2 }) }]),
    ).not.toThrow();
  });
});

describe('aggregateAllMods', () => {
  it('sums effects from multiple mods', () => {
    const slots: ModSlot[] = [
      {
        index: 0,
        type: 'general',
        mod: makeMod(['+100% Damage']),
        rank: 0,
      },
      {
        index: 1,
        type: 'general',
        mod: makeMod(['+60% Multishot']),
        rank: 0,
      },
    ];

    const total = aggregateAllMods(slots);
    expect(total.baseDamage).toBeCloseTo(1.0);
    expect(total.multishot).toBeCloseTo(0.6);
  });

  it('skips empty slots', () => {
    const slots: ModSlot[] = [
      { index: 0, type: 'general' },
      {
        index: 1,
        type: 'general',
        mod: makeMod(['+50% Damage']),
        rank: 0,
      },
    ];

    const total = aggregateAllMods(slots);
    expect(total.baseDamage).toBeCloseTo(0.5);
  });

  it('uses max rank when rank not specified', () => {
    const mod = makeMod(['+50% Damage', '+100% Damage', '+165% Damage']);
    const slots: ModSlot[] = [{ index: 0, type: 'general', mod }];

    const total = aggregateAllMods(slots);
    expect(total.baseDamage).toBeCloseTo(1.65);
  });

  it('applies Umbral multiplier from equipped count for each Umbral mod', () => {
    const mkUmbra = (unique_name: string) =>
      makeMod(['+100 Health', '+200 Health'], {
        unique_name,
        name: 'Umbral Vitality',
        mod_set: 'UmbraModSet',
        fusion_limit: 1,
      });
    const slots: ModSlot[] = [
      { index: 0, type: 'general', mod: mkUmbra('/u/a'), rank: 1 },
      { index: 1, type: 'general', mod: mkUmbra('/u/b'), rank: 1 },
    ];
    const total = aggregateAllMods(slots);
    expect(total.healthFlat).toBeCloseTo(200 * 1.3 * 2);
  });
});
