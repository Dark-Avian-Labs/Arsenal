import {
  ARTIFACT_PROMOTION_MAX,
  GEAR_STAT_LABELS,
  artifactRarityColor,
  formatStatValue,
  outOfRangeArtifactLabels,
  trimNumber,
} from '@shared/catalog';
import { BASE_CRIT_DMG, type FinalStats } from '@shared/formulas';
import { type GearPieceInput } from '@shared/pieceStats';
import type { ReactNode } from 'react';

import { gearSubstats, type GearView } from './GearTile';
import type { ArtifactView, HeroRow } from './types';

export function statRows(stats: FinalStats) {
  return [
    ['HP', Math.round(stats.hp)],
    ['ATK', Math.round(stats.atk)],
    ['DEF', Math.round(stats.def)],
    ['AS', Math.round(stats.atkSpd)],
    ['CC', stats.critRate, '%'],
    ['CD', BASE_CRIT_DMG + stats.critDmg, '%'],
    ['HE', stats.healingEffect],
    ['RR', stats.rageRegen, '%'],
    ['RR (Auto)', stats.rageRegenAuto],
  ] as const;
}

export function OutfitStatsList({ stats, baseline }: { stats: FinalStats; baseline?: FinalStats }) {
  const before = baseline && statRows(baseline);
  return (
    <dl className="outfit-result-stats">
      {statRows(stats).map(([label, value, unit], i) => {
        const delta = before ? Number((value - before[i]![1]).toFixed(1)) : 0;
        return (
          <div key={label} className="outfit-result-stats__row">
            <dt>{label}</dt>
            <dd>
              {delta !== 0 && (
                <span className={delta > 0 ? 'text-success' : 'text-danger'}>
                  {delta > 0 ? '+' : ''}
                  {trimNumber(delta)}
                  {unit}
                </span>
              )}
              <strong>
                {trimNumber(value)}
                {unit}
              </strong>
            </dd>
          </div>
        );
      })}
    </dl>
  );
}

export function gearToPieceInput(row: GearView): GearPieceInput {
  return {
    id: row.id,
    slot: row.slot,
    setKey: row.set_key,
    mainStat: row.main_stat,
    mainValue: row.main_value,
    mainBonus: row.main_bonus,
    substats: gearSubstats(row),
    equippedHeroSlug: row.equipped_hero_slug,
  };
}

export function heroBase(hero: HeroRow) {
  return {
    hp: hero.hp,
    atk: hero.atk,
    def: hero.def,
    atkInterval: hero.atk_interval,
    rrAuto: hero.rr_auto,
    rrAttack: hero.rr_attack,
    rrAttacked: hero.rr_attacked,
  };
}

const ARTIFACT_PIP_DIP = [0, 0.36, 0.72, 0.36, 0] as const;

export function ArtifactPortrait({
  src,
  size,
  title,
  promotion = 0,
  rarity = '',
  starRating = 0,
  mark = null,
}: {
  src: string | null;
  size: number;
  title?: string;
  promotion?: number;
  rarity?: string;
  starRating?: number;
  mark?: ReactNode;
}) {
  const filled = Math.max(0, Math.min(ARTIFACT_PROMOTION_MAX, Math.trunc(promotion)));
  const pip = Math.max(5, Math.floor((size - 2) / 5));
  const color = artifactRarityColor(rarity, starRating);
  return (
    <div
      className="gear-tile gear-tile--artifact"
      style={{ width: size, height: size }}
      title={title}
    >
      <div className="gear-tile__clip">
        {src ? (
          <img
            key={src}
            className="gear-tile__art"
            src={src}
            alt=""
            onError={(e) => (e.currentTarget.hidden = true)}
          />
        ) : null}
        {title && (
          <span aria-hidden className="artifact-initials">
            {title.slice(0, 2).toUpperCase()}
          </span>
        )}
      </div>
      {mark}
      <div className="artifact-pips" style={{ fontSize: pip, color }} aria-hidden>
        {ARTIFACT_PIP_DIP.map((dip, index) => (
          <span
            key={index}
            className={`artifact-pip${index < filled ? ' is-filled' : ''}`}
            style={{ transform: `translateY(${dip * pip}px)` }}
          >
            <span className="artifact-pip__facet" />
          </span>
        ))}
      </div>
    </div>
  );
}

export function artifactStatLines(
  row: ArtifactView,
): Array<{ key: string; text: string; illegal: boolean }> {
  const illegal = new Set(outOfRangeArtifactLabels(row));
  const lines = [
    {
      key: 'hp',
      text: `HP ${row.hp_base}${row.hp_bonus > 0 ? `+${row.hp_bonus}` : ''}`,
      illegal: illegal.has('HP') || illegal.has('HP bonus'),
    },
    {
      key: 'atk',
      text: `ATK ${row.atk_base}${row.atk_bonus > 0 ? `+${row.atk_bonus}` : ''}`,
      illegal: illegal.has('ATK') || illegal.has('ATK bonus'),
    },
  ];
  if (row.secondary_stat && row.secondary_value != null) {
    lines.push({
      key: 'secondary',
      text: `${GEAR_STAT_LABELS[row.secondary_stat]} ${formatStatValue(row.secondary_stat, row.secondary_value)}`,
      illegal: illegal.has(GEAR_STAT_LABELS[row.secondary_stat]),
    });
  }
  return lines;
}
