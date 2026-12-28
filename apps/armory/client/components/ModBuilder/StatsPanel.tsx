import { MaterialSymbol } from '@dark-avian-labs/ui';
import { getLocale, useLocale } from '@dark-avian-labs/ui';
import { useEffect, useMemo, useState, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';

import { tr } from '../../i18n/tr';
import type { IncarnonData, IncarnonSelection } from '../../types/incarnon';
import type {
  Companion,
  Warframe,
  Weapon,
  EquipmentType,
  ModSlot,
  ValenceBonus,
} from '../../types/warframe';
import { extractArchonShardBonuses } from '../../utils/archonShardBonuses';
import { formatPercent } from '../../utils/damage';
import { calculateWeaponDps, type WeaponCalcResult } from '../../utils/damageCalc';
import { isAvatarStatsEquipmentType } from '../../utils/equipmentKind';
import { localizedName, pickLocalizedText } from '../../utils/localizedText';
import { getDispositionPips, getEffectiveRivenDisposition } from '../../utils/riven';
import {
  calculateWarframeStats,
  getWarframeBaseStatsAtMaxRank,
  type AvatarStatsEntity,
  type WarframeBonusEffects,
} from '../../utils/warframeCalc';
import type { ShardSlotConfig, ShardType } from './ArchonShardSlots';

type AvatarEquipment = Warframe | Companion;

interface StatsPanelProps {
  equipment: AvatarEquipment | Weapon;
  type: EquipmentType;
  displayName?: string;
  abilities?: ReactNode;
  slots?: ModSlot[];
  originalSlots?: ModSlot[];
  shardSlots?: ShardSlotConfig[];
  shardTypes?: ShardType[];
  valenceBonus?: ValenceBonus | null;
  incarnonEnabled?: boolean;
  incarnonData?: IncarnonData | null;
  incarnonSelections?: IncarnonSelection[];
  readOnly?: boolean;
  headerActions?: ReactNode;
}

export function StatsPanel({
  equipment,
  type,
  displayName,
  abilities,
  slots,
  originalSlots,
  shardSlots,
  shardTypes,
  valenceBonus,
  incarnonEnabled = false,
  incarnonData = null,
  incarnonSelections,
  readOnly,
  headerActions,
}: StatsPanelProps) {
  const { t } = useTranslation();
  const isAvatar = isAvatarStatsEquipmentType(type);
  return (
    <div className="glass-panel overflow-visible p-4">
      <div className="mb-3 flex items-start justify-between gap-2">
        <h3 className="text-muted text-sm font-semibold tracking-wider uppercase">
          {originalSlots ? t('builder.preview') : t('stats.title')}
        </h3>
        {headerActions ? (
          <div className="flex shrink-0 items-center gap-1">{headerActions}</div>
        ) : null}
      </div>

      {isAvatar ? (
        <AvatarStats
          avatar={equipment as AvatarEquipment}
          readOnly={readOnly}
          compact={type === 'companion'}
          displayName={displayName}
          abilities={type === 'warframe' ? abilities : undefined}
          slots={slots}
          originalSlots={originalSlots}
          shardSlots={type === 'warframe' ? shardSlots : undefined}
          shardTypes={type === 'warframe' ? shardTypes : undefined}
        />
      ) : (
        <WeaponStats
          weapon={equipment as Weapon}
          slots={slots}
          originalSlots={originalSlots}
          valenceBonus={valenceBonus}
          incarnonEnabled={incarnonEnabled}
          incarnonData={incarnonData}
          incarnonSelections={incarnonSelections}
        />
      )}
    </div>
  );
}

function AvatarStats({
  avatar,
  readOnly,
  compact,
  displayName,
  abilities,
  slots,
  originalSlots,
  shardSlots,
  shardTypes,
}: {
  avatar: AvatarEquipment;
  readOnly?: boolean;
  compact: boolean;
  displayName?: string;
  abilities?: ReactNode;
  slots?: ModSlot[];
  originalSlots?: ModSlot[];
  shardSlots?: ShardSlotConfig[];
  shardTypes?: ShardType[];
}) {
  const { t } = useTranslation();
  const locale = useLocale();
  const entity = avatar as AvatarStatsEntity & AvatarEquipment;
  const shardBonuses = useMemo<WarframeBonusEffects>(() => {
    return extractArchonShardBonuses(shardSlots, shardTypes);
  }, [shardSlots, shardTypes]);

  const baseStats = useMemo(() => getWarframeBaseStatsAtMaxRank(entity), [entity]);

  const calc = useMemo(() => {
    if (!slots) return null;
    return calculateWarframeStats(entity, slots, shardBonuses);
  }, [entity, slots, shardBonuses]);

  const sprintSpeed = 'sprint_speed' in avatar ? avatar.sprint_speed : undefined;
  const passiveWiki =
    'passive_description_wiki' in avatar ? avatar.passive_description_wiki : undefined;
  const passiveBase =
    'passive_description' in avatar
      ? pickLocalizedText(
          avatar.passive_description,
          'passive_description_de' in avatar ? avatar.passive_description_de : undefined,
          locale,
        )
      : undefined;

  const original = useMemo(
    () => (originalSlots ? calculateWarframeStats(entity, originalSlots, shardBonuses) : null),
    [originalSlots, entity, shardBonuses],
  );
  const baseStatsDisplay: Array<{
    label: string;
    baseDisplay: string | undefined;
    moddedDisplay?: string;
    previous?: string;
    color?: StatColor;
  }> = [
    (() => {
      const base = baseStats.health;
      const m = calc?.health.modded;
      return {
        label: t('stats.health'),
        baseDisplay: base?.toFixed(0),
        moddedDisplay: m != null ? m.toFixed(0) : undefined,
        previous: original ? original.health.modded.toFixed(0) : undefined,
        color: base != null && m != null ? statColor(base, m) : undefined,
      };
    })(),
    (() => {
      const base = baseStats.shield;
      const m = calc?.shield.modded;
      return {
        label: t('stats.shield'),
        baseDisplay: base?.toFixed(0),
        moddedDisplay: m != null ? m.toFixed(0) : undefined,
        previous: original ? original.shield.modded.toFixed(0) : undefined,
        color: base != null && m != null ? statColor(base, m) : undefined,
      };
    })(),
    (() => {
      const base = baseStats.armor;
      const m = calc?.armor.modded;
      return {
        label: t('stats.armor'),
        baseDisplay: base?.toFixed(0),
        moddedDisplay: m != null ? m.toFixed(0) : undefined,
        previous: original ? original.armor.modded.toFixed(0) : undefined,
        color: base != null && m != null ? statColor(base, m) : undefined,
      };
    })(),
    ...(!compact
      ? [
          (() => {
            const base = sprintSpeed;
            const m = calc?.sprintSpeed.modded;
            return {
              label: t('stats.sprintSpeed'),
              baseDisplay: base?.toFixed(2),
              moddedDisplay: m != null ? m.toFixed(2) : undefined,
              previous: original ? original.sprintSpeed.modded.toFixed(2) : undefined,
              color: base != null && m != null ? statColor(base, m) : undefined,
            };
          })(),
        ]
      : []),
    (() => {
      const base = baseStats.power;
      const m = calc?.energy.modded;
      return {
        label: t('stats.energy'),
        baseDisplay: base?.toFixed(0),
        moddedDisplay: m != null ? m.toFixed(0) : undefined,
        previous: original ? original.energy.modded.toFixed(0) : undefined,
        color: base != null && m != null ? statColor(base, m) : undefined,
      };
    })(),
  ];

  const abilityStats: Array<{
    label: string;
    baseDisplay: string;
    moddedDisplay?: string;
    previous?: string;
    color?: StatColor;
  }> =
    !compact && calc
      ? [
          {
            label: t('stats.duration'),
            baseDisplay: '100%',
            moddedDisplay: `${calc.abilityDuration.modded.toFixed(0)}%`,
            previous: original ? `${original.abilityDuration.modded.toFixed(0)}%` : undefined,
            color: statColor(100, calc.abilityDuration.modded),
          },
          {
            label: t('stats.efficiency'),
            baseDisplay: '100%',
            moddedDisplay: `${calc.abilityEfficiency.modded.toFixed(0)}%`,
            previous: original ? `${original.abilityEfficiency.modded.toFixed(0)}%` : undefined,
            color: statColor(100, calc.abilityEfficiency.modded),
          },
          {
            label: t('stats.range'),
            baseDisplay: '100%',
            moddedDisplay: `${calc.abilityRange.modded.toFixed(0)}%`,
            previous: original ? `${original.abilityRange.modded.toFixed(0)}%` : undefined,
            color: statColor(100, calc.abilityRange.modded),
          },
          {
            label: t('stats.strength'),
            baseDisplay: '100%',
            moddedDisplay: `${calc.abilityStrength.modded.toFixed(0)}%`,
            previous: original ? `${original.abilityStrength.modded.toFixed(0)}%` : undefined,
            color: statColor(100, calc.abilityStrength.modded),
          },
        ]
      : [];

  const passiveText = useMemo(() => {
    if (compact) return '';
    const wiki = passiveWiki?.trim() ?? '';
    const base = passiveBase?.trim() ?? '';
    let raw: string;
    if (wiki && base) {
      const wikiWordCount = wiki.split(/\s+/).filter(Boolean).length;
      const baseWordCount = base.split(/\s+/).filter(Boolean).length;
      const looksTruncated = wikiWordCount <= 3 || wiki.length < Math.max(20, base.length * 0.6);
      raw = looksTruncated && baseWordCount > wikiWordCount ? base : wiki;
    } else {
      raw = wiki || base;
    }
    return raw ? formatPassiveLineBreaks(raw) : '';
  }, [compact, passiveBase, passiveWiki]);

  return (
    <div className="space-y-2">
      {avatar.image_path && (
        <img
          src={`/images${avatar.image_path}`}
          alt={avatar.name}
          className="rounded-ui mx-auto mb-3 h-24 w-24 object-cover"
          onError={(e) => {
            (e.target as HTMLImageElement).style.display = 'none';
          }}
        />
      )}
      <div className="text-foreground text-center text-sm font-semibold">
        {displayName ?? localizedName(avatar, locale)}
      </div>
      <div className="text-muted text-center text-xs">
        {t('stats.mr')} <span className="font-mono tabular-nums">{avatar.mastery_req}</span>
      </div>

      <div className="mt-3 space-y-1.5">
        {baseStatsDisplay.map(
          (stat) =>
            stat.baseDisplay != null && (
              <div key={stat.label} className="flex justify-between text-xs">
                <span className="text-muted">{stat.label}</span>
                <span
                  className={`font-mono font-medium tabular-nums ${stat.moddedDisplay != null && stat.color !== 'text-foreground' ? stat.color : 'text-foreground'}`}
                >
                  <StatValue
                    before={stat.previous}
                    after={stat.moddedDisplay ?? stat.baseDisplay}
                    lower={stat.label === t('stats.reload')}
                  />
                </span>
              </div>
            ),
        )}
      </div>

      {abilityStats.length > 0 && (
        <div className="border-glass-divider mt-3 border-t pt-2">
          <div className="text-muted text-[10px] font-semibold uppercase">
            {t('stats.abilityStats')}
          </div>
          <div className="mt-1 space-y-1.5">
            {abilityStats.map((stat) => (
              <div key={stat.label} className="flex justify-between text-xs">
                <span className="text-muted">{stat.label}</span>
                <span
                  className={`font-mono font-medium tabular-nums ${stat.moddedDisplay != null && stat.color !== 'text-foreground' ? stat.color : 'text-foreground'}`}
                >
                  <StatValue
                    before={stat.previous}
                    after={stat.moddedDisplay ?? stat.baseDisplay}
                    lower={stat.label === t('stats.reload')}
                  />
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {passiveText && (
        <details
          open={!readOnly || passiveText.length < 200}
          className="border-glass-divider mt-3 border-t pt-2"
        >
          <summary className="text-muted cursor-pointer text-[10px] font-semibold uppercase">
            {t('stats.passive')}
          </summary>
          <div className="text-muted mt-1 text-xs leading-relaxed">
            <PassiveText text={passiveText} />
          </div>
        </details>
      )}

      {abilities && <div className="border-glass-divider mt-3 border-t pt-2">{abilities}</div>}
    </div>
  );
}

const DT_ICON_MAP: Record<string, string> = {
  DT_IMPACT: '01_impact',
  DT_IMPACT_COLOR: '01_impact',
  DT_PUNCTURE: '02_puncture',
  DT_PUNCTURE_COLOR: '02_puncture',
  DT_SLASH: '03_slash',
  DT_SLASH_COLOR: '03_slash',
  DT_FIRE: '04_heat',
  DT_FIRE_COLOR: '04_heat',
  DT_FREEZE: '05_cold',
  DT_FREEZE_COLOR: '05_cold',
  DT_ELECTRICITY: '06_electricity',
  DT_ELECTRICITY_COLOR: '06_electricity',
  DT_TOXIN: '07_toxin',
  DT_TOXIN_COLOR: '07_toxin',
  DT_BLAST: '08_blast',
  DT_BLAST_COLOR: '08_blast',
  DT_RADIATION: '09_radiation',
  DT_RADIATION_COLOR: '09_radiation',
  DT_GAS: '10_gas',
  DT_GAS_COLOR: '10_gas',
  DT_MAGNETIC: '11_magnetic',
  DT_MAGNETIC_COLOR: '11_magnetic',
  DT_VIRAL: '12_viral',
  DT_VIRAL_COLOR: '12_viral',
  DT_CORROSIVE: '13_corrosive',
  DT_CORROSIVE_COLOR: '13_corrosive',
  DT_VOID: '14_void',
  DT_VOID_COLOR: '14_void',
  DT_TAU: '15_tau',
  DT_TAU_COLOR: '15_tau',
  DT_TRUE: '20_true',
  DT_TRUE_COLOR: '20_true',
};

function formatPassiveLineBreaks(text: string): string {
  let s = text.replace(/\r\n/g, '\n');
  s = s.replace(/\.([A-Z]{3,})\b/g, '.\n$1');
  s = s.replace(/\)([A-Z]{3,})\b/g, ')\n$1');
  return s;
}

function PassiveText({ text }: { text: string }) {
  const parts = text.split(/(<[^>]+>|\|[A-Z_]+\|)/g);

  return (
    <span className="inline whitespace-pre-line">
      {parts.map((part, i) => {
        const tagMatch = part.match(/^<([^>]+)>$/);
        if (tagMatch) {
          const tag = tagMatch[1];
          const iconFile = DT_ICON_MAP[tag];
          if (iconFile) {
            return (
              <img
                key={i}
                src={`/icons/elements/${iconFile}.png`}
                alt={tag}
                className="mb-px inline-block"
                style={{ height: 12, width: 12 }}
                draggable={false}
              />
            );
          }
          return null;
        }

        const varMatch = part.match(/^\|([A-Z_]+)\|$/);
        if (varMatch) {
          return (
            <span key={i} className="text-accent font-semibold" title={varMatch[1]}>
              ?
            </span>
          );
        }

        return <span key={i}>{part}</span>;
      })}
    </span>
  );
}

interface FireBehavior {
  name?: string;
  projectileSpeed?: number;
  [key: string]: unknown;
}

function readProjectileSpeed(fb: Record<string, unknown>): number | undefined {
  const candidates = [fb.projectileSpeed, fb.ProjectileSpeed, fb.projectile_speed];
  for (const c of candidates) {
    if (typeof c === 'number' && Number.isFinite(c)) {
      return c;
    }
  }
  return undefined;
}

function readFireBehaviorName(fb: Record<string, unknown>, index: number): string {
  const n = fb.name ?? fb.Name ?? fb.modeName ?? fb.ModeName;
  if (typeof n === 'string' && n.trim()) {
    return n.trim();
  }
  return tr('stats.mode', { n: index + 1 });
}

function normalizeFireBehaviorsJson(raw: string | undefined): FireBehavior[] {
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.map((entry, index) => {
      const o =
        entry && typeof entry === 'object' && !Array.isArray(entry)
          ? (entry as Record<string, unknown>)
          : {};
      const projectileSpeed = readProjectileSpeed(o);
      const name = readFireBehaviorName(o, index);
      return { ...o, name, projectileSpeed };
    });
  } catch {
    return [];
  }
}

type StatColor = 'text-foreground' | 'text-success' | 'text-danger';

function statColor(base: number, modded: number, lowerIsBetter = false): StatColor {
  const diff = modded - base;
  if (Math.abs(diff) < 0.0001) return 'text-foreground';
  const positive = lowerIsBetter ? diff < 0 : diff > 0;
  return positive ? 'text-success' : 'text-danger';
}

function StatValue({
  before,
  after,
  lower = false,
  color,
}: {
  before?: string;
  after?: string | number;
  lower?: boolean;
  color?: StatColor;
}) {
  if (!before || before === after) return <>{after}</>;
  return (
    <>
      <span className="text-muted">{before} → </span>
      <span className={color ?? statColor(parseFloat(before), parseFloat(String(after)), lower)}>
        {after}
      </span>
    </>
  );
}

function formatBigNumber(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(2)}M`;
  if (n >= 10_000) return `${(n / 1000).toFixed(1)}k`;
  if (n >= 1000) return `${(n / 1000).toFixed(2)}k`;
  if (n >= 100) return n.toFixed(1);
  return n.toFixed(2);
}

function WeaponStats({
  weapon,
  slots,
  originalSlots,
  valenceBonus,
  incarnonEnabled = false,
  incarnonData = null,
  incarnonSelections,
}: {
  weapon: Weapon;
  slots?: ModSlot[];
  originalSlots?: ModSlot[];
  valenceBonus?: ValenceBonus | null;
  incarnonEnabled?: boolean;
  incarnonData?: IncarnonData | null;
  incarnonSelections?: IncarnonSelection[];
}) {
  const { t } = useTranslation();
  const calc: WeaponCalcResult | null = useMemo(() => {
    if (!slots) return null;
    return calculateWeaponDps(weapon, slots, valenceBonus, {
      enabled: incarnonEnabled,
      data: incarnonData,
      selections: incarnonSelections,
    });
  }, [weapon, slots, valenceBonus, incarnonEnabled, incarnonData, incarnonSelections]);

  const fireBehaviors = useMemo(
    () => normalizeFireBehaviorsJson(weapon.fire_behaviors),
    [weapon.fire_behaviors],
  );

  const isMelee = weapon.range != null;
  const rivenDisposition = getEffectiveRivenDisposition(weapon);
  const dispositionPips = rivenDisposition != null ? getDispositionPips(rivenDisposition) : null;

  const original = useMemo(
    () =>
      originalSlots
        ? calculateWeaponDps(weapon, originalSlots, valenceBonus, {
            enabled: incarnonEnabled,
            data: incarnonData,
            selections: incarnonSelections,
          })
        : null,
    [weapon, originalSlots, valenceBonus, incarnonEnabled, incarnonData, incarnonSelections],
  );
  const moddedStats: Array<{
    label: string;
    baseDisplay: string | number | undefined;
    moddedDisplay?: string;
    previous?: string;
    color?: StatColor;
  }> = [
    (() => {
      const base = calc?.base.totalDamage ?? weapon.total_damage;
      const m = calc?.modded.totalDamage;
      return {
        label: t('stats.totalDamage'),
        baseDisplay: base?.toFixed(1),
        moddedDisplay: m != null ? m.toFixed(1) : undefined,
        previous: original ? original.modded.totalDamage.toFixed(1) : undefined,
        color: base != null && m != null ? statColor(base, m) : undefined,
      };
    })(),
    (() => {
      const base = calc?.base.critChance ?? weapon.critical_chance;
      const m = calc?.modded.critChance;
      return {
        label: t('stats.critChance'),
        baseDisplay: base ? formatPercent(base) : undefined,
        moddedDisplay: m != null ? formatPercent(m) : undefined,
        previous: original ? formatPercent(original.modded.critChance) : undefined,
        color: base != null && m != null ? statColor(base, m) : undefined,
      };
    })(),
    (() => {
      const base = calc?.base.critMultiplier ?? weapon.critical_multiplier;
      const m = calc?.modded.critMultiplier;
      return {
        label: t('stats.critMultiplier'),
        baseDisplay: base ? `${base.toFixed(1)}x` : undefined,
        moddedDisplay: m != null ? `${m.toFixed(1)}x` : undefined,
        previous: original ? `${original.modded.critMultiplier.toFixed(1)}x` : undefined,
        color: base != null && m != null ? statColor(base, m) : undefined,
      };
    })(),
    (() => {
      const base = calc?.base.statusChance ?? weapon.proc_chance;
      const m = calc?.modded.statusChance;
      return {
        label: t('stats.statusChance'),
        baseDisplay: base ? formatPercent(base) : undefined,
        moddedDisplay: m != null ? formatPercent(m) : undefined,
        previous: original ? formatPercent(original.modded.statusChance) : undefined,
        color: base != null && m != null ? statColor(base, m) : undefined,
      };
    })(),
    (() => {
      const base = calc?.base.fireRate ?? weapon.fire_rate;
      const m = calc?.modded.fireRate;
      return {
        label: isMelee ? t('stats.attackSpeed') : t('stats.fireRate'),
        baseDisplay: base?.toFixed(2),
        moddedDisplay: m != null ? m.toFixed(2) : undefined,
        previous: original ? original.modded.fireRate.toFixed(2) : undefined,
        color: base != null && m != null ? statColor(base, m) : undefined,
      };
    })(),
    ...(!isMelee
      ? [
          (() => {
            const base = calc?.base.multishot ?? weapon.multishot ?? 1;
            const m = calc?.modded.multishot;
            return {
              label: t('stats.multishot'),
              baseDisplay: base.toFixed(2),
              moddedDisplay: m != null ? m.toFixed(2) : undefined,
              previous: original ? original.modded.multishot.toFixed(2) : undefined,
              color: m != null ? statColor(base, m) : undefined,
            };
          })(),
        ]
      : []),
    ...(!isMelee
      ? [
          (() => {
            const base = calc?.base.magazineSize ?? weapon.magazine_size;
            const m = calc?.modded.magazineSize;
            return {
              label: t('stats.magazine'),
              baseDisplay: base,
              moddedDisplay: m != null ? String(m) : undefined,
              previous: original ? String(original.modded.magazineSize) : undefined,
              color: base != null && m != null ? statColor(base, m) : undefined,
            };
          })(),
          (() => {
            const base = calc?.base.reloadTime ?? weapon.reload_time;
            const m = calc?.modded.reloadTime;
            return {
              label: t('stats.reload'),
              baseDisplay: base ? `${base.toFixed(1)}s` : undefined,
              moddedDisplay: m != null ? `${m.toFixed(2)}s` : undefined,
              previous: original ? `${original.modded.reloadTime.toFixed(2)}s` : undefined,
              color: base != null && m != null ? statColor(base, m, true) : undefined,
            };
          })(),
        ]
      : []),
  ];

  const staticStats: Array<{
    label: string;
    value: string | number | undefined;
  }> = [
    { label: t('stats.accuracy'), value: weapon.accuracy?.toFixed(1) },
    { label: t('stats.noise'), value: weapon.noise },
    { label: t('stats.trigger'), value: weapon.trigger_type },
  ];

  if (isMelee) {
    staticStats.push(
      { label: t('stats.range'), value: weapon.range?.toFixed(1) },
      { label: t('stats.followThrough'), value: weapon.follow_through?.toFixed(2) },
      { label: t('stats.heavyAttack'), value: weapon.heavy_attack_damage?.toFixed(1) },
    );
  }

  return (
    <div className="space-y-2">
      {weapon.image_path && (
        <img
          src={`/images${weapon.image_path}`}
          alt={weapon.name}
          className="rounded-ui mx-auto mb-3 h-24 w-24 object-cover"
          onError={(e) => {
            (e.target as HTMLImageElement).style.display = 'none';
          }}
        />
      )}
      <div className="text-foreground text-center text-sm font-semibold">
        {localizedName(weapon, getLocale())}
      </div>
      <div className="text-muted text-center text-xs">
        {t('stats.mr')} <span className="font-mono tabular-nums">{weapon.mastery_req}</span>
        {weapon.product_category && ` · ${weapon.product_category}`}
      </div>

      <div className="mt-3 space-y-1.5">
        {moddedStats.map(
          (stat) =>
            stat.baseDisplay != null && (
              <div key={stat.label} className="flex justify-between text-xs">
                <span className="text-muted">{stat.label}</span>
                <span
                  className={`font-mono font-medium tabular-nums ${stat.moddedDisplay != null && stat.color !== 'text-foreground' ? stat.color : 'text-foreground'}`}
                >
                  <StatValue
                    before={stat.previous}
                    after={stat.moddedDisplay ?? stat.baseDisplay}
                    lower={stat.label === t('stats.reload')}
                  />
                </span>
              </div>
            ),
        )}
      </div>

      <div className="space-y-1.5">
        {rivenDisposition != null && dispositionPips != null && (
          <div className="flex justify-between text-xs">
            <span className="text-muted">{t('stats.rivenDispo')}</span>
            <span className="text-foreground flex items-center gap-1 font-medium">
              <span
                style={{
                  fontFamily: 'Roboto, sans-serif',
                  fontSize: '1.5em',
                  lineHeight: 1,
                }}
              >
                {'●'.repeat(dispositionPips)}
                {'○'.repeat(5 - dispositionPips)}
              </span>
              <span className="font-mono tabular-nums">{rivenDisposition.toFixed(3)}</span>
            </span>
          </div>
        )}
        {staticStats.map(
          (stat) =>
            stat.value != null && (
              <div key={stat.label} className="flex justify-between text-xs">
                <span className="text-muted">{stat.label}</span>
                <span className="text-foreground font-mono font-medium tabular-nums">
                  {stat.value}
                </span>
              </div>
            ),
        )}
      </div>

      {calc && (
        <div className="border-glass-divider mt-3 border-t pt-2">
          <div className="flex items-center justify-between">
            <span className="text-muted text-[10px] font-semibold uppercase">{t('stats.dps')}</span>
            <DpsInfoTip isMelee={isMelee} />
          </div>
          <div className="mt-1 space-y-1">
            <div className="flex justify-between text-xs">
              <span className="text-muted">{t('stats.avgHit')}</span>
              <span className="text-foreground font-mono font-semibold tabular-nums">
                <StatValue
                  before={original ? formatBigNumber(original.averageHit) : undefined}
                  after={formatBigNumber(calc.averageHit)}
                  color={original ? statColor(original.averageHit, calc.averageHit) : undefined}
                />
              </span>
            </div>
            <div className="flex justify-between text-xs">
              <span className="text-muted">{t('stats.burstDps')}</span>
              <span className="text-accent font-mono font-semibold tabular-nums">
                <StatValue
                  before={original ? formatBigNumber(original.burstDps) : undefined}
                  after={formatBigNumber(calc.burstDps)}
                  color={original ? statColor(original.burstDps, calc.burstDps) : undefined}
                />
              </span>
            </div>
            {!isMelee && (
              <div className="flex justify-between text-xs">
                <span className="text-muted">{t('stats.sustainedDps')}</span>
                <span className="text-accent font-mono font-semibold tabular-nums">
                  <StatValue
                    before={original ? formatBigNumber(original.sustainedDps) : undefined}
                    after={formatBigNumber(calc.sustainedDps)}
                    color={
                      original ? statColor(original.sustainedDps, calc.sustainedDps) : undefined
                    }
                  />
                </span>
              </div>
            )}
            <div className="flex justify-between text-xs">
              <span className="text-muted">{t('stats.statusPerSec')}</span>
              <span className="text-foreground font-mono font-medium tabular-nums">
                <StatValue
                  before={original?.statusPerSec.toFixed(2)}
                  after={calc.statusPerSec.toFixed(2)}
                />
              </span>
            </div>
          </div>
        </div>
      )}

      {fireBehaviors.some((fb) => fb.projectileSpeed != null) && (
        <div className="border-glass-divider mt-3 border-t pt-2">
          <div className="text-muted text-[10px] font-semibold uppercase">
            {t('stats.projectileSpeed')}
          </div>
          <div className="mt-1 space-y-0.5">
            {fireBehaviors.map((fb, i) =>
              fb.projectileSpeed != null ? (
                <div key={i} className="flex justify-between text-xs">
                  <span className="text-muted">{fb.name}</span>
                  <span className="text-foreground font-mono font-medium tabular-nums">
                    {fb.projectileSpeed} m/s
                  </span>
                </div>
              ) : null,
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function DpsInfoTip({ isMelee }: { isMelee: boolean }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const btnRef = useRef<HTMLButtonElement>(null);
  const tooltipRef = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);

  useEffect(() => {
    if (!open) return undefined;

    const handleOutside = (event: MouseEvent | TouchEvent) => {
      const target = event.target as Node | null;
      if (!target) return;
      if (btnRef.current?.contains(target)) return;
      if (tooltipRef.current?.contains(target)) return;
      setOpen(false);
    };

    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('touchstart', handleOutside);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('touchstart', handleOutside);
    };
  }, [open]);

  const toggle = () => {
    setOpen((prev) => {
      if (!prev && btnRef.current) {
        const r = btnRef.current.getBoundingClientRect();
        setPos({ top: r.bottom + 4, left: r.right });
      }
      return !prev;
    });
  };

  return (
    <>
      <button
        ref={btnRef}
        type="button"
        className="text-muted/60 hover:bg-glass-hover hover:text-muted flex h-4 w-4 items-center justify-center rounded-full transition-colors"
        onClick={toggle}
        title={t('stats.helpTitle')}
        aria-label={t('stats.helpTitle')}
      >
        <MaterialSymbol name="info" style={{ fontSize: 14 }} />
      </button>
      {open &&
        pos &&
        createPortal(
          <div
            ref={tooltipRef}
            className="border-glass-border text-muted rounded-ui fixed z-[9999] w-52 border bg-black/40 px-[var(--pad-field-x)] py-[var(--pad-field-y)] text-[10px] leading-snug shadow-2xl backdrop-blur-xl"
            style={{
              top: pos.top,
              left: pos.left,
              transform: 'translateX(-100%)',
            }}
          >
            <p>
              <strong className="text-foreground">{t('stats.avgHit')}</strong>
              {t('stats.helpAvgHit')}
            </p>
            <p className="mt-1">
              <strong className="text-foreground">{t('stats.burstDps')}</strong>
              {t('stats.helpBurst')}
            </p>
            {!isMelee && (
              <p className="mt-1">
                <strong className="text-foreground">{t('stats.sustainedDps')}</strong>
                {t('stats.helpSustained')}
              </p>
            )}
            <p className="mt-1">
              <strong className="text-foreground">{t('stats.statusPerSec')}</strong>
              {t('stats.helpStatus')}
            </p>
          </div>,
          document.body,
        )}
    </>
  );
}
