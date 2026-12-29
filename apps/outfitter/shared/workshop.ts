import { z } from 'zod';

import {
  GEAR_STAT_KEYS,
  SUBSTAT_RANGE,
  gaugeRatio,
  PERCENT_STATS,
  type GearStatKey,
} from './catalog.ts';
import { HIGH_ROLL, KEEP_RULES, rateGear, RANK_SCORE } from './gearRating.ts';
import {
  REROLL_TOOL_IDS,
  hammerTool,
  crystalTool,
  SET_ASCEND,
  occupiedStats,
  setSub,
  type RerollableGear,
  type RerollToolId,
  type RerollSuggestion,
} from './gearReroll.ts';
import { SET_BY_KEY } from './sets.ts';

// https://watcher-of-realms.fandom.com/wiki/Gem_Enhancement#Evolution_Gem
// Spirit recipes are separate. A T1 set may support either material or both.
const evolutionGroups = [
  { from: ['salvation'], to: ['lights_grace'] },
  { from: ['mana_spring', 'asclepius'], to: ['invigoration', 'morale', 'wings_of_grace'] },
  { from: ['annihilating_might', 'calamity', 'whirlwind'], to: ['warlord', 'wicked_vengeance'] },
  {
    from: ['the_styx', 'the_doom', 'hawk_eye', 'fracture', 'curse', 'fatality'],
    to: ['ageless_wrath', 'infernal_roar', 'soulbound_arcana', 'cataclysm', 'hells_lament'],
  },
  { from: ['life_force'], to: ['immortal_warrior', 'astral_guardian'] },
  { from: ['the_glacier', 'guardian'], to: ['unshaken_will', 'tempered_will'] },
];

export const workshopPlanSchema = z
  .object({
    tool: z.enum(REROLL_TOOL_IDS),
    stat: z.enum(GEAR_STAT_KEYS).nullable(),
    replacement: z.enum(GEAR_STAT_KEYS).nullable(),
    set: z.string().max(80).nullable(),
    rolls: z.partialRecord(z.enum(GEAR_STAT_KEYS), z.number()),
  })
  .strict()
  .refine(({ tool, stat, replacement, rolls, set }) => {
    const keys = Object.keys(rolls) as GearStatKey[];
    if (
      keys.some(
        (key) => rolls[key]! < SUBSTAT_RANGE[key].min || rolls[key]! > SUBSTAT_RANGE[key].max,
      )
    )
      return false;
    if (tool.endsWith('crystal'))
      return !!stat && !replacement && !set && keys.every((key) => key === stat);
    if (tool.endsWith('hammer')) return !stat && !replacement && !set && keys.length <= 4;
    if (tool === 'transmutation_gem')
      return !!stat && !!replacement && stat !== replacement && !set && !keys.length;
    const tier = set && SET_BY_KEY[set]?.tier;
    return (
      !stat &&
      !replacement &&
      !keys.length &&
      (tier === 2 || (tool === 'evolution_gem' && tier === 3))
    );
  });
export type Plan = z.infer<typeof workshopPlanSchema>;

export function availableTools(piece: RerollableGear): RerollToolId[] {
  const tools: RerollToolId[] = [];
  if (lines(piece).length) {
    tools.push(crystalTool(piece.prefix), hammerTool(piece.prefix));
    if (piece.prefix !== 'none') tools.push('transmutation_gem');
  }
  if (destinations(piece, 'evolution_gem').length) tools.push('evolution_gem');
  const spirit = SET_ASCEND[piece.set_key];
  if (spirit) tools.push(spirit.tool);
  return tools;
}

export function lines(piece: RerollableGear) {
  return ([1, 2, 3, 4] as const).flatMap((slot) => {
    const stat = piece[`sub${slot}_stat`],
      value = piece[`sub${slot}_value`];
    return stat && value != null ? [{ slot, stat, value }] : [];
  });
}
export function destinations(piece: RerollableGear, tool: RerollToolId) {
  if (tool === 'evolution_gem')
    return (
      evolutionGroups
        .find((group) => group.from.includes(piece.set_key))
        ?.to.map((key) => SET_BY_KEY[key]) ?? []
    );
  const spirit = SET_ASCEND[piece.set_key];
  return spirit?.tool === tool ? [SET_BY_KEY[spirit.to]] : [];
}
export function replacements(piece: RerollableGear, stat: GearStatKey | null) {
  const line = lines(piece).find((l) => l.stat === stat);
  if (!line) return [];
  const taken = occupiedStats(piece, line.slot);
  return GEAR_STAT_KEYS.filter((key) => key !== stat && !taken.has(key));
}

export function initialPlan(
  piece: RerollableGear,
  tool: RerollToolId,
  suggestion?: RerollSuggestion,
): Plan {
  const gem = tool === 'transmutation_gem';
  const stat =
    gem || tool.endsWith('crystal')
      ? (suggestion?.fromStat ?? lines(piece)[0]?.stat ?? null)
      : null;
  const replacement = gem ? (suggestion?.toStat ?? replacements(piece, stat)[0] ?? null) : null;
  const set = destinations(piece, tool)[0]?.key ?? null;
  return { tool, stat, replacement, set, rolls: {} };
}

export function hammerExample(piece: RerollableGear, ruleName: string | null): Plan['rolls'] {
  const rule = KEEP_RULES.find((r) => r.name === ruleName);
  const rolls: Plan['rolls'] = {};
  if (!rule) return rolls;
  const wanted = lines(piece).filter((l) => rule.subPool.includes(l.stat));
  wanted.sort(
    (a, b) => Number(rule.essentials.includes(b.stat)) - Number(rule.essentials.includes(a.stat)),
  );
  for (const { stat, value } of wanted.slice(0, 2)) {
    const scale = PERCENT_STATS.has(stat) ? 10 : 1;
    rolls[stat] = Math.max(value, Math.ceil(SUBSTAT_RANGE[stat].max * HIGH_ROLL * scale) / scale);
  }
  return rolls;
}

export function simulate(piece: RerollableGear, plan: Plan) {
  let result = { ...piece };
  if (!availableTools(piece).includes(plan.tool)) return result;
  if (plan.set && destinations(piece, plan.tool).some((s) => s.key === plan.set))
    return { ...result, set_key: plan.set };
  for (const line of lines(piece)) {
    const { stat, slot, value } = line;
    if (
      plan.tool === 'transmutation_gem' &&
      stat === plan.stat &&
      plan.replacement &&
      replacements(piece, stat).includes(plan.replacement)
    ) {
      const next = plan.replacement;
      result = {
        ...result,
        ...setSub(result, slot, next, gaugeRatio(stat, value) * SUBSTAT_RANGE[next].max),
      };
    } else if (
      plan.tool.endsWith('hammer') ||
      (plan.tool.endsWith('crystal') && stat === plan.stat)
    ) {
      const roll = plan.rolls[stat];
      if (roll != null && roll >= SUBSTAT_RANGE[stat].min && roll <= SUBSTAT_RANGE[stat].max)
        result = { ...result, ...setSub(result, slot, stat, roll) };
    }
  }
  return result;
}

export function nextRankTarget(piece: RerollableGear, stat: GearStatKey) {
  const line = lines(piece).find((l) => l.stat === stat);
  if (!line) return null;
  const current = RANK_SCORE[rateGear(piece).rank];
  const improves = (v: number) =>
    RANK_SCORE[rateGear(setSub(piece, line.slot, stat, v)).rank] > current;
  const scale = PERCENT_STATS.has(stat) ? 10 : 1;
  let low = Math.ceil(line.value * scale),
    high = SUBSTAT_RANGE[stat].max * scale;
  if (!improves(high / scale)) return null;
  while (low < high) {
    const mid = Math.floor((high + low) / 2);
    if (improves(mid / scale)) high = mid;
    else low = mid + 1;
  }
  return high / scale;
}
