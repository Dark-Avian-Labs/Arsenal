import { MaterialSymbol, SelectDropdown } from '@dark-avian-labs/ui';
import { useTranslation } from 'react-i18next';

import orokinReactorImg from '../../assets/orokin-reactor.png';
import { tr } from '../../i18n/tr';
import type { BuildVisibility } from '../../types/warframe';
import type { FormaCount } from '../../utils/formaCounter';
import { GlassTooltip } from '../GlassTooltip';

interface CapacityBarProps {
  previewing?: boolean;
  capacity: {
    baseCapacity: number;
    capacityBonus: number;
    totalDrain: number;
    remaining: number;
  };
  formaCost?: FormaCount;
  formaMode?: boolean;
  onFormaToggle?: () => void;
  orokinReactor?: boolean;
  onOrokinReactorToggle?: () => void;
  incarnonEnabled?: boolean;
  onIncarnonToggle?: () => void;
  incarnonAvailable?: boolean;
  buildVisibility?: BuildVisibility;
  onBuildVisibilityChange?: (next: BuildVisibility) => void;
  readOnly?: boolean;
}

const VISIBILITY_OPTIONS = [
  { value: 'private', label: tr('visibility.private') },
  { value: 'unlisted', label: tr('visibility.unlisted') },
  { value: 'public', label: tr('visibility.public') },
];

function toolToggleClass(active: boolean, variant: 'success' | 'warning'): string {
  const activeClass =
    variant === 'warning'
      ? 'border-warning bg-warning/10 text-warning'
      : 'border-success bg-success/10 text-success';
  const idleClass =
    'border-glass-border text-muted hover:border-glass-border-hover hover:text-foreground';
  return `flex items-center justify-center rounded-ui border transition-[color,background-color,border-color] duration-200 disabled:cursor-not-allowed disabled:opacity-50 ${active ? activeClass : idleClass}`;
}

export function CapacityBar({
  previewing,
  capacity,
  formaCost,
  formaMode,
  onFormaToggle,
  orokinReactor = false,
  onOrokinReactorToggle,
  incarnonEnabled = false,
  onIncarnonToggle,
  incarnonAvailable = false,
  buildVisibility = 'private',
  onBuildVisibilityChange,
  readOnly = false,
}: CapacityBarProps) {
  const { t } = useTranslation();
  const totalAvailable = capacity.baseCapacity + capacity.capacityBonus;
  const used = capacity.totalDrain;
  const percentage = totalAvailable > 0 ? Math.min((used / totalAvailable) * 100, 100) : 0;
  const isOverCapacity = capacity.remaining < 0;

  return (
    <div className="glass-panel p-3">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-muted">
            {previewing ? t('builder.preview') : t('builder.capacity')}
          </span>
          <span className={`font-semibold ${isOverCapacity ? 'text-danger' : 'text-foreground'}`}>
            {used} / {totalAvailable}
          </span>
          {capacity.capacityBonus > 0 && (
            <span className="text-success">
              (+{capacity.capacityBonus} {t('builder.fromAuraStance')}
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {formaCost && formaCost.total > 0 && (
            <div className="flex items-center gap-2">
              {formaCost.regular > 0 && (
                <GlassTooltip
                  width="w-72"
                  content={
                    <>
                      <div className="text-foreground text-xs font-semibold">
                        {t('builder.forma')}
                      </div>
                      <div className="text-muted mt-0.5 text-[10px]">{t('builder.formaHint')}</div>
                    </>
                  }
                >
                  <span className="flex items-center gap-0.5">
                    <img src="/icons/forma.png" alt="Forma" className="h-4 w-4 object-contain" />
                    <span className="text-foreground text-xs font-medium">{formaCost.regular}</span>
                  </span>
                </GlassTooltip>
              )}
              {formaCost.universal > 0 && (
                <GlassTooltip
                  width="w-72"
                  content={
                    <>
                      <div className="text-foreground text-xs font-semibold">
                        {t('builder.omniForma')}
                      </div>
                      <div className="text-muted mt-0.5 text-[10px]">
                        {t('builder.omniFormaHint')}
                      </div>
                    </>
                  }
                >
                  <span className="flex items-center gap-0.5">
                    <img
                      src="/icons/forma-omni.png"
                      alt="Omni Forma"
                      className="h-4 w-4 object-contain"
                    />
                    <span className="text-foreground text-xs font-medium">
                      {formaCost.universal}
                    </span>
                  </span>
                </GlassTooltip>
              )}
              {formaCost.umbra > 0 && (
                <GlassTooltip
                  width="w-72"
                  content={
                    <>
                      <div className="text-foreground text-xs font-semibold">
                        {t('builder.umbralForma')}
                      </div>
                      <div className="text-muted mt-0.5 text-[10px]">
                        {t('builder.umbralFormaHint')}
                      </div>
                    </>
                  }
                >
                  <span className="flex items-center gap-0.5">
                    <img
                      src="/icons/forma-umbra.png"
                      alt="Umbra Forma"
                      className="h-4 w-4 object-contain"
                    />
                    <span className="text-foreground text-xs font-medium">{formaCost.umbra}</span>
                  </span>
                </GlassTooltip>
              )}
              {formaCost.stance > 0 && (
                <GlassTooltip
                  width="w-72"
                  content={
                    <>
                      <div className="text-foreground text-xs font-semibold">
                        {t('builder.stanceForma')}
                      </div>
                      <div className="text-muted mt-0.5 text-[10px]">
                        {t('builder.stanceFormaHint')}
                      </div>
                    </>
                  }
                >
                  <span className="flex items-center gap-0.5">
                    <img
                      src="/icons/forma-stance.png"
                      alt="Stance Forma"
                      className="h-4 w-4 object-contain"
                    />
                    <span className="text-foreground text-xs font-medium">{formaCost.stance}</span>
                  </span>
                </GlassTooltip>
              )}
            </div>
          )}

          <div className="flex items-center gap-1">
            {onIncarnonToggle && incarnonAvailable && (
              <button
                type="button"
                onClick={onIncarnonToggle}
                disabled={readOnly}
                aria-pressed={incarnonEnabled}
                aria-label={t('builder.incarnonUpgrades')}
                title={t('builder.incarnonUpgrades')}
                className={`${toolToggleClass(incarnonEnabled, 'success')} h-[22px] w-[22px]`}
              >
                <MaterialSymbol name="account_tree" style={{ fontSize: 14 }} />
              </button>
            )}
            {onOrokinReactorToggle && (
              <button
                type="button"
                onClick={onOrokinReactorToggle}
                disabled={readOnly}
                aria-pressed={orokinReactor}
                aria-label={t('builder.orokinReactor')}
                title={t('builder.orokinReactor')}
                className={`${toolToggleClass(orokinReactor, 'success')} h-[22px] w-[22px]`}
              >
                <img
                  src={orokinReactorImg}
                  alt=""
                  className="h-3.5 w-3.5 object-contain"
                  draggable={false}
                />
              </button>
            )}
            {onBuildVisibilityChange && (
              <SelectDropdown
                className="w-24"
                triggerClassName="form-input select-dropdown-trigger flex w-full cursor-pointer items-center justify-between gap-[var(--gap-icon)] px-[var(--pad-control-sm-x)] py-[var(--pad-control-sm-y)] text-left text-[10px] disabled:cursor-not-allowed disabled:opacity-50"
                value={buildVisibility}
                options={VISIBILITY_OPTIONS}
                onChange={(v) => onBuildVisibilityChange(v as BuildVisibility)}
                disabled={readOnly}
                buttonAriaLabel={t('builder.visibility')}
                preserveOrder
              />
            )}
            {onFormaToggle && (
              <button
                type="button"
                onClick={onFormaToggle}
                aria-pressed={formaMode}
                aria-label={t('builder.formaMode')}
                title={t('builder.formaMode')}
                className={`${toolToggleClass(!!formaMode, 'warning')} gap-[var(--gap-icon)] px-[var(--pad-control-sm-x)] py-[var(--pad-control-sm-y)] text-[10px]`}
              >
                <img src="/icons/forma.png" alt="" className="h-3.5 w-3.5 object-contain" />
                {t('builder.forma')}
              </button>
            )}
          </div>

          <span className={`font-semibold ${isOverCapacity ? 'text-danger' : 'text-success'}`}>
            {capacity.remaining} {t('builder.remaining')}
          </span>
        </div>
      </div>

      <div className="bg-glass-active h-2 overflow-hidden rounded-full">
        <div
          className={`h-full rounded-full transition-[width,background-color] duration-300 ${
            isOverCapacity ? 'bg-danger' : percentage > 80 ? 'bg-warning' : 'bg-accent'
          }`}
          style={{ width: `${Math.min(percentage, 100)}%` }}
        />
      </div>
    </div>
  );
}
