import { useLocale } from '@dark-avian-labs/ui';
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';

import { helminthReplacedAbilityIndex } from '../../../shared/buildReference.js';
import { useApi } from '../../hooks/useApi';
import { useHelminthReplacement } from '../../hooks/useHelminthReplacement';
import type { Warframe, Ability, BuildConfig } from '../../types/warframe';
import { parseWarframeAbilityRefs } from '../../utils/buildConfigPersist';
import { localizedName, pickLocalizedText } from '../../utils/localizedText';
import { DamageTypeInlineText } from '../DamageTypeInlineText';
import { GlassTooltip } from '../GlassTooltip';

export interface ParsedAbility {
  name: string;
  description?: string;
  index: number;
  unique_name?: string;
}

interface AbilityBarProps {
  warframe: Warframe;
  helminthConfig?: BuildConfig['helminth'];
  onHelminthChange: (config: BuildConfig['helminth'] | undefined) => void;
  activeAbilityIndex?: number | null;
  onAbilityClick: (index: number) => void;
  readOnly?: boolean;
}

export function AbilityBar({
  warframe,
  helminthConfig,
  onHelminthChange,
  activeAbilityIndex,
  onAbilityClick,
  readOnly = false,
}: AbilityBarProps) {
  const { t } = useTranslation();
  const locale = useLocale();
  const warframeAbilityRefs = parseWarframeAbilityRefs(warframe);
  const { selectedReplacement } = useHelminthReplacement(helminthConfig, warframeAbilityRefs);
  const replacedAbilityIndex = helminthReplacedAbilityIndex(helminthConfig, warframeAbilityRefs);

  const abilityUniqueNames = useMemo(() => {
    try {
      if (warframe.abilities) {
        const parsed = JSON.parse(warframe.abilities) as Array<Record<string, string>>;
        return parsed.map((a) => a.abilityUniqueName || a.uniqueName).filter(Boolean);
      }
    } catch {}
    return [] as string[];
  }, [warframe.abilities]);

  const abilityNamesParam =
    abilityUniqueNames.length > 0
      ? `&ability_names=${encodeURIComponent(abilityUniqueNames.join(','))}`
      : '';

  const { data: warframeAbilities } = useApi<{ items: Ability[] }>(
    `/api/abilities?warframe=${encodeURIComponent(warframe.unique_name)}${abilityNamesParam}`,
  );

  const ownAbilities = useMemo<ParsedAbility[]>(() => {
    try {
      if (warframe.abilities) {
        const parsed = JSON.parse(warframe.abilities) as Array<{
          abilityName?: string;
          name?: string;
          abilityUniqueName?: string;
          uniqueName?: string;
          description?: string;
        }>;
        return parsed.map((a, i) => ({
          name: a.abilityName || a.name || `Ability ${i + 1}`,
          description: a.description,
          index: i,
          unique_name: a.abilityUniqueName || a.uniqueName,
        }));
      }
    } catch {}
    return Array.from({ length: 4 }, (_, i) => ({
      name: `Ability ${i + 1}`,
      index: i,
    }));
  }, [warframe.abilities]);

  const dbAbilities = warframeAbilities?.items || [];

  const getDbAbility = (ability: ParsedAbility): Ability | undefined => {
    if (!ability.unique_name) return undefined;
    return dbAbilities.find((a) => a.unique_name === ability.unique_name);
  };

  const getAbilityIcon = (ability: ParsedAbility): string | undefined => {
    const dbAb = getDbAbility(ability);
    if (dbAb?.image_path) return `/images${dbAb.image_path}`;
    return undefined;
  };

  const handleRemoveHelminth = () => {
    onHelminthChange(undefined);
  };

  return (
    <div>
      <div className="text-muted mb-2 text-[10px] font-semibold uppercase">
        {t('builder.abilities')}
      </div>
      <div className="flex flex-wrap items-center justify-center gap-2">
        {ownAbilities.map((ability) => {
          const isReplaced = replacedAbilityIndex === ability.index;
          const isActive = activeAbilityIndex === ability.index;
          const dbAbility = getDbAbility(ability);
          const ownName = pickLocalizedText(ability.name, dbAbility?.name_de, locale);
          const displayName =
            isReplaced && selectedReplacement
              ? localizedName(selectedReplacement, locale)
              : ownName;
          const icon =
            isReplaced && selectedReplacement?.image_path
              ? `/images${selectedReplacement.image_path}`
              : getAbilityIcon(ability);
          const initial = displayName.charAt(0).toUpperCase();
          const dbAb = getDbAbility(ability);
          const energyCost = isReplaced ? selectedReplacement?.energy_cost : dbAb?.energy_cost;

          return (
            <GlassTooltip
              key={ability.index}
              width="w-80"
              content={
                <>
                  <div className="flex items-center justify-between">
                    <div className="text-foreground text-xs font-semibold">{displayName}</div>
                    {energyCost != null && energyCost > 0 && (
                      <div className="text-accent text-[10px] font-medium">
                        {energyCost} {t('stats.energy')}
                      </div>
                    )}
                  </div>
                  {isReplaced && (
                    <div className="text-danger mt-0.5 text-[10px]">
                      {t('builder.replacedWas', { name: ownName })}
                    </div>
                  )}
                  {ability.description && !isReplaced && (
                    <div className="text-muted mt-0.5 text-[10px] leading-relaxed break-words whitespace-normal">
                      <DamageTypeInlineText
                        text={
                          pickLocalizedText(
                            ability.description,
                            dbAbility?.description_de,
                            locale,
                          ) ?? ''
                        }
                      />
                    </div>
                  )}
                  {isReplaced && selectedReplacement?.description && (
                    <div className="text-muted mt-0.5 text-[10px] leading-relaxed break-words whitespace-normal">
                      <DamageTypeInlineText
                        text={
                          pickLocalizedText(
                            selectedReplacement.description,
                            selectedReplacement.description_de,
                            locale,
                          ) ?? ''
                        }
                      />
                    </div>
                  )}
                </>
              }
            >
              <button
                type="button"
                disabled={readOnly}
                onClick={() => {
                  if (!readOnly) onAbilityClick(ability.index);
                }}
                className={`relative flex h-12 w-12 items-center justify-center rounded-lg border transition-[color,background-color,border-color] duration-200 ${
                  isActive
                    ? 'border-accent bg-accent-weak/20 ring-accent ring-1'
                    : isReplaced
                      ? 'border-danger/50 bg-danger/10'
                      : 'border-glass-border bg-glass hover:border-glass-border-hover hover:bg-glass-hover'
                } ${readOnly ? 'cursor-default opacity-90' : ''}`}
              >
                {icon ? (
                  <img
                    key={icon}
                    src={icon}
                    onError={(e) => {
                      e.currentTarget.hidden = true;
                    }}
                    alt=""
                    className="invert-on-light h-10 w-10 rounded object-cover"
                    draggable={false}
                  />
                ) : null}
                <span
                  className={`asset-fallback text-lg font-bold ${isReplaced ? 'text-danger' : 'text-muted/50'}`}
                >
                  {initial}
                </span>
                <span
                  className={`absolute -top-1 -left-1 flex h-4 w-4 items-center justify-center rounded-full text-[10px] font-bold ${
                    isReplaced ? 'bg-danger text-white' : 'bg-glass-active text-muted'
                  }`}
                >
                  {ability.index + 1}
                </span>
              </button>
            </GlassTooltip>
          );
        })}

        {helminthConfig && !readOnly && (
          <button
            type="button"
            onClick={handleRemoveHelminth}
            className="border-danger/30 text-danger hover:bg-danger/10 rounded-ui ml-2 border px-[var(--pad-control-sm-x)] py-[var(--pad-control-sm-y)] text-[10px] transition-[color,background-color,border-color] duration-200"
          >
            {t('common.reset')}
          </button>
        )}
      </div>
    </div>
  );
}
