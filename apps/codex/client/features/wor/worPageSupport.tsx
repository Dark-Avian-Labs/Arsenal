import { MaterialSymbol } from '@dark-avian-labs/ui';
import type { TFunction } from 'i18next';
import { memo, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import {
  ARTIFACT_GAUGE_EMPTY,
  ARTIFACT_GAUGE_FILLED,
  CLASS_DISPLAY_NAMES,
  FACTION_DISPLAY_NAMES,
  FACTIONS,
  GAUGE_COLORS,
  HERO_AWAKENING_LABELS,
  HERO_CLASSES,
  heroHasAwakening,
  DEMON_LEVEL_MIN,
} from '../../../server/games/wor/constants';
import type { FactionKey, HeroClassKey } from '../../../server/games/wor/constants';

export type WorTab = 'heroes' | 'artifacts' | 'demons';

export type WorHero = {
  id: number;
  name: string;
  class: string;
  faction: string;
  faction_secondary?: string | null;
  star_rating?: number;
  is_lord?: number;
  is_regular?: number;
  is_ancient?: number;
  is_limited?: number;
  owned: number;
  gauge_level: number;
  reference_tier?: string | null;
  portrait_path?: string | null;
};

export type WorArtifact = {
  id: number;
  name: string;
  class?: string | null;
  star_rating?: number;
  owned: number;
  gauge_level: number;
  reference_tier?: string | null;
  portrait_path?: string | null;
  exclusive_hero_slug?: string | null;
  exclusive_hero_name?: string | null;
  exclusive_hero_portrait?: string | null;
  is_universal?: number;
};

export type WorDemon = {
  id: number;
  name: string;
  rarity?: string;
  star_rating?: number;
  owned: number;
  gauge_level: number;
  max_level: number;
  portrait_path?: string | null;
};

export type WorAccount = {
  id: number;
  account_name: string;
  is_active?: number;
};

export type WorStats = { total: number; owned: number; maxed: number };

function assetStemMap(modules: Record<string, string>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [assetPath, src] of Object.entries(modules)) {
    const file = assetPath.split('/').pop();
    if (!file) continue;
    out[file.replace(/\.[^.]+$/, '')] = src;
  }
  return out;
}

export const ICONS = assetStemMap(
  import.meta.glob('../../../../../packages/wor-assets/ranks/*.png', {
    eager: true,
    import: 'default',
  }) as Record<string, string>,
);

const CLASS_ICONS = assetStemMap(
  import.meta.glob('../../../../../packages/wor-assets/classes/*.svg', {
    eager: true,
    import: 'default',
  }) as Record<string, string>,
);

const FACTION_ICONS = assetStemMap(
  import.meta.glob('../../../../../packages/wor-assets/factions/*.png', {
    eager: true,
    import: 'default',
  }) as Record<string, string>,
);

export const HIDE_COMPLETED_STORAGE_KEY = 'codex-wor-hide-completed';

export function readHideCompletedPreference(): boolean {
  try {
    return localStorage.getItem(HIDE_COMPLETED_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

export function applyHideCompleted<T extends { owned: number }>(
  rows: T[],
  search: string,
  hideCompleted: boolean,
): T[] {
  if (!hideCompleted || search.trim().length > 0) return rows;
  return rows.filter((row) => row.owned !== 1);
}

export function gaugeAfterOwnedToggle(
  entity: WorTab,
  currentGauge: number,
  nextOwned: number,
): number {
  if (nextOwned === 0) return 0;
  if (entity === 'demons') return Math.max(currentGauge, DEMON_LEVEL_MIN);
  return currentGauge;
}

type Translate = TFunction;

function renderStars(t: Translate, count?: number, iconKey?: string): string | ReactNode {
  if (!count || count <= 0) return '-';
  const iconSrc = ICONS[iconKey ?? `star${count}`];
  if (!iconSrc) return `${count}★`;
  return (
    <>
      {Array.from({ length: count }).map((_, index) => (
        <img
          key={`${count}-${index}`}
          src={iconSrc}
          alt={t('wor.stars', { count })}
          title={t('wor.stars', { count })}
        />
      ))}
    </>
  );
}

function renderGauge(level: number, max: number): string {
  const filled = Math.max(0, Math.min(level, max));
  return `${ARTIFACT_GAUGE_FILLED.repeat(filled)}${ARTIFACT_GAUGE_EMPTY.repeat(Math.max(0, max - filled))}`;
}

function ownedButtonClass(owned: number, interactive: boolean): string {
  if (!interactive) {
    return owned
      ? 'status-btn helminth-btn yes cursor-default border-success/35 bg-success/10 text-success/80'
      : 'status-btn helminth-btn unavailable';
  }
  return owned ? 'status-btn helminth-btn yes' : 'status-btn helminth-btn empty';
}

function ownedDisplay(owned: number): string {
  return owned ? '\u2713' : '\u2014';
}

export function isExclusiveArtifact(artifact: WorArtifact): boolean {
  return artifact.is_universal === 0 || Boolean(artifact.exclusive_hero_slug);
}

export function isRedStarHero(hero: WorHero): boolean {
  return Boolean(hero.is_lord);
}

export function isRedStarDemon(demon: WorDemon): boolean {
  return demon.rarity === 'captain';
}

export type SummonPoolBadge = 'regular' | 'ancient';

export function summonPoolBadge(
  hero: Pick<WorHero, 'is_regular' | 'is_ancient'>,
): SummonPoolBadge | null {
  if (hero.is_regular) return 'regular';
  if (hero.is_ancient) return 'ancient';
  return null;
}

function portraitTitle(
  t: Translate,
  name: string,
  pool: SummonPoolBadge | null,
  isLimited: boolean | undefined,
): string {
  const tags: string[] = [];
  if (pool === 'regular') tags.push(t('wor.terms.regular'));
  if (pool === 'ancient') tags.push(t('wor.terms.ancient'));
  if (isLimited) tags.push(t('wor.terms.limited'));
  return tags.length > 0 ? `${name} (${tags.join(', ')})` : name;
}

function WorPortrait({
  portraitPath,
  name,
  summonPool,
  isLimited,
}: {
  portraitPath?: string | null;
  name: string;
  summonPool?: SummonPoolBadge | null;
  isLimited?: boolean;
}) {
  const { t } = useTranslation();
  const poolLabel =
    summonPool === 'regular'
      ? t('wor.terms.regularPool')
      : summonPool === 'ancient'
        ? t('wor.terms.ancientPool')
        : null;
  return (
    <span className="wor-portrait">
      {portraitPath ? (
        <img
          src={portraitPath}
          alt=""
          width={32}
          height={32}
          loading="lazy"
          title={portraitTitle(t, name, summonPool ?? null, isLimited)}
        />
      ) : (
        <span className="wor-portrait-placeholder" aria-hidden="true" />
      )}
      {summonPool && poolLabel ? (
        <span
          className={`wor-pool-badge wor-pool-badge--${summonPool}`}
          title={poolLabel}
          role="img"
          aria-label={poolLabel}
        />
      ) : null}
      {isLimited ? (
        <span
          className="wor-limited-badge"
          title={t('wor.terms.limited')}
          role="img"
          aria-label={t('wor.terms.limited')}
        >
          <MaterialSymbol name="timelapse" filled className="wor-limited-badge__icon" />
        </span>
      ) : null}
    </span>
  );
}

export function worClassIconSrc(classKey: string): string | undefined {
  return CLASS_ICONS[classKey];
}

export function worFactionIconSrc(factionKey: string): string | undefined {
  return FACTION_ICONS[factionKey];
}

export function WorIcon({
  src,
  alt,
  className,
  size = 28,
}: {
  src: string | undefined;
  alt: string;
  className?: string;
  size?: number;
}) {
  if (!src) {
    return (
      <span
        className={className}
        title={alt}
        aria-label={alt}
        style={{ display: 'block', width: size, height: size }}
      />
    );
  }
  return <img className={className} src={src} alt={alt} title={alt} width={size} height={size} />;
}

export function WorClassIcon({ classKey }: { classKey: string }) {
  const key = classKey as HeroClassKey;
  const label = CLASS_DISPLAY_NAMES[key] ?? classKey;
  if (!(HERO_CLASSES as readonly string[]).includes(key)) {
    return <span className="text-muted">—</span>;
  }
  return <WorIcon className="invert-on-light" src={worClassIconSrc(key)} alt={label} />;
}

function WorFactionIcon({ factionKey }: { factionKey: string }) {
  const key = factionKey as FactionKey;
  const label = FACTION_DISPLAY_NAMES[key] ?? factionKey;
  if (key === 'unaffiliated') {
    return (
      <MaterialSymbol
        name="person_off"
        title={label}
        className="text-muted"
        style={{ fontSize: 28 }}
      />
    );
  }
  if (!(FACTIONS as readonly string[]).includes(key)) {
    return <span className="text-muted">—</span>;
  }
  return <WorIcon src={worFactionIconSrc(key)} alt={label} />;
}

export function WorFactionIcons({
  primary,
  secondary,
}: {
  primary: string;
  secondary?: string | null;
}) {
  if (!secondary || secondary === primary) {
    return <WorFactionIcon factionKey={primary} />;
  }
  return (
    <span className="wor-faction-icons">
      <WorFactionIcon factionKey={primary} />
      <WorFactionIcon factionKey={secondary} />
    </span>
  );
}

export function WorArtifactUserCell({
  classKey,
  exclusiveHeroName,
  exclusiveHeroPortrait,
  isUniversal,
}: {
  classKey?: string | null;
  exclusiveHeroName?: string | null;
  exclusiveHeroPortrait?: string | null;
  isUniversal?: number;
}) {
  const { t } = useTranslation();
  const showHeroPortrait =
    isUniversal === 0 && exclusiveHeroPortrait && exclusiveHeroPortrait.length > 0;
  if (showHeroPortrait) {
    const label = exclusiveHeroName
      ? t('wor.row.exclusiveTo', { name: exclusiveHeroName })
      : t('wor.row.heroExclusive');
    return (
      <img
        src={exclusiveHeroPortrait}
        alt={label}
        title={label}
        width={28}
        height={28}
        className="wor-artifact-hero-icon"
        loading="lazy"
      />
    );
  }
  if (classKey) {
    return <WorClassIcon classKey={classKey} />;
  }
  return <span className="text-muted">—</span>;
}

function gaugeLabel(tab: WorTab, level: number): string {
  if (tab === 'heroes') return HERO_AWAKENING_LABELS[level] ?? `A${level}`;
  if (tab === 'artifacts') return `${level}\u2605`;
  return String(level);
}

export interface WorRowProps {
  tab: WorTab;
  name: string;
  portraitPath?: string | null;
  summonPool?: SummonPoolBadge | null;
  isLimited?: boolean;
  owned: number;
  gaugeLevel: number;
  gaugeMax: number;
  starRating?: number;
  starIconKey?: string;
  extraCells?: ReactNode;
  onToggleOwned: () => void;
  onCycleGauge: () => void;
}

export const WorRow = memo(function WorRow({
  tab,
  name,
  portraitPath,
  summonPool,
  isLimited,
  owned,
  gaugeLevel,
  gaugeMax,
  starRating,
  starIconKey,
  extraCells,
  onToggleOwned,
  onCycleGauge,
}: WorRowProps) {
  const { t } = useTranslation();
  const awakeningLocked = tab === 'heroes' && !heroHasAwakening(starRating);
  const gaugeDisabled = owned !== 1 || awakeningLocked;
  return (
    <tr className={owned === 1 ? 'wor-completed-row' : undefined}>
      <td className="item-name">
        <span className="name-with-mark">
          <WorPortrait
            portraitPath={portraitPath}
            name={name}
            summonPool={summonPool}
            isLimited={isLimited}
          />
          <span className="truncate">{name}</span>
        </span>
      </td>
      {extraCells}
      <td className="stars-cell">{renderStars(t, starRating, starIconKey)}</td>
      <td className="status-cell">
        <div className="wor-action-cell">
          <button
            type="button"
            className={ownedButtonClass(owned, true)}
            onClick={onToggleOwned}
            aria-label={t('wor.row.toggleOwned', { name })}
          >
            {ownedDisplay(owned)}
          </button>
        </div>
      </td>
      <td className="level-cell">
        <div className="wor-action-cell">
          <button
            type="button"
            className="gauge-btn"
            style={{
              color: awakeningLocked
                ? GAUGE_COLORS[0]
                : (GAUGE_COLORS[gaugeLevel] ?? GAUGE_COLORS[0]),
              opacity: awakeningLocked ? 0.45 : undefined,
              cursor: awakeningLocked ? 'default' : undefined,
            }}
            disabled={gaugeDisabled}
            onClick={onCycleGauge}
            aria-label={
              awakeningLocked
                ? t('wor.row.awakeningUnavailable', { name })
                : t('wor.row.cycleProgression', { name })
            }
            title={awakeningLocked ? t('wor.row.noAwakening') : undefined}
          >
            {awakeningLocked
              ? '\u2014'
              : tab === 'artifacts'
                ? renderGauge(gaugeLevel, gaugeMax)
                : gaugeLabel(tab, gaugeLevel)}
          </button>
        </div>
      </td>
    </tr>
  );
});
