import { MaterialSymbol } from '@dark-avian-labs/ui';
import { useTranslation } from 'react-i18next';

import type { IncarnonData, IncarnonPerkOption } from '../../types/incarnon';
import { DamageTypeInlineText } from '../DamageTypeInlineText';

interface IncarnonPickerPanelProps {
  tier: number;
  incarnonData: IncarnonData;
  onSelectPerk: (perkName: string) => void;
  onTurnOff: () => void;
  onClose: () => void;
}

function PerkRow({ option, onClick }: { option: IncarnonPerkOption; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="border-glass-border hover:border-glass-border-hover hover:bg-glass-hover rounded-ui flex w-full items-start gap-[var(--gap-icon)] border px-[var(--pad-menu-x)] py-[var(--pad-menu-y)] text-left transition-[color,background-color,border-color] duration-200"
    >
      {option.imagePath ? (
        <img
          src={`/images${option.imagePath}`}
          alt=""
          className="invert-on-light rounded-ui h-10 w-10 shrink-0 object-contain"
          draggable={false}
        />
      ) : (
        <div className="bg-glass text-muted/40 rounded-ui flex h-10 w-10 shrink-0 items-center justify-center text-sm font-bold">
          {option.name.charAt(0)}
        </div>
      )}
      <div className="min-w-0 pt-0.5">
        <div className="text-foreground text-sm font-medium">{option.name}</div>
        <div className="text-muted/60 mt-0.5 text-[11px] leading-relaxed break-words whitespace-normal">
          <DamageTypeInlineText text={option.description} />
        </div>
      </div>
    </button>
  );
}

export function IncarnonPickerPanel({
  tier,
  incarnonData,
  onSelectPerk,
  onTurnOff,
  onClose,
}: IncarnonPickerPanelProps) {
  const { t } = useTranslation();
  const evolution = incarnonData.evolutions.find((e) => e.tier === tier);
  const options = evolution?.options ?? [];

  return (
    <div className="mod-builder-side-panel flex min-h-0 flex-col">
      <div className="mb-3 flex items-center justify-between">
        <div>
          <h2 className="text-foreground text-lg font-semibold">{t('builder.incarnonUpgrade')}</h2>
          <p className="text-muted text-xs">Select Evolution {tier} perk</p>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="border-glass-border text-muted hover:bg-glass-hover hover:text-foreground rounded-ui border px-[var(--pad-control-sm-x)] py-[var(--pad-control-sm-y)] text-xs transition-[color,background-color,border-color] duration-200"
        >
          {t('builder.backToMods')}
        </button>
      </div>

      {evolution?.challenge && (
        <p className="text-muted mb-3 text-[11px] leading-relaxed">{evolution.challenge}</p>
      )}

      <div className="custom-scroll max-h-[calc(100vh-420px)] overflow-y-auto">
        <div className="space-y-1.5">
          <button
            type="button"
            onClick={onTurnOff}
            className="border-glass-border hover:border-glass-border-hover hover:bg-glass-hover rounded-ui flex w-full items-start gap-[var(--gap-icon)] border border-dashed px-[var(--pad-menu-x)] py-[var(--pad-menu-y)] text-left transition-[color,background-color,border-color] duration-200"
          >
            <div className="text-muted rounded-ui flex h-10 w-10 shrink-0 items-center justify-center">
              <MaterialSymbol name="hide_source" style={{ fontSize: 24 }} />
            </div>
            <div className="min-w-0 pt-0.5">
              <div className="text-foreground text-sm font-medium">{t('builder.notUnlocked')}</div>
              <div className="text-muted/50 mt-0.5 text-[11px] leading-tight">
                {t('builder.excludeEvolution')}
              </div>
            </div>
          </button>

          {options.map((option) => (
            <PerkRow key={option.name} option={option} onClick={() => onSelectPerk(option.name)} />
          ))}
        </div>
      </div>
    </div>
  );
}
