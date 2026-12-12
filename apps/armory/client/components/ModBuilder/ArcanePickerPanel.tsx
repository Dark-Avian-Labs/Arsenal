import { useLocale } from '@dark-avian-labs/ui';
import { useState, useRef, useEffect, useLayoutEffect, useCallback } from 'react';
import { useTranslation } from 'react-i18next';

import { useApi } from '../../hooks/useApi';
import type { EquipmentType } from '../../types/warframe';
import { getMaxRank, getArcaneDescription } from '../../utils/arcaneUtils';
import { localizedName, matchesLocalizedName } from '../../utils/localizedText';
import { DamageTypeInlineText } from '../DamageTypeInlineText';
import { GlassTooltip } from '../GlassTooltip';
import { ArcaneCardPreview } from '../ModCard/ArcaneCardPreview';
import { DEFAULT_ARCANE_LAYOUT, normalizeArcaneRarity } from '../ModCard/cardLayout';
import type { Arcane } from './ArcaneSlots';

interface ArcanePickerPanelProps {
  equipmentType: EquipmentType;
  currentArcaneName?: string;
  onSelect: (arcane: Arcane) => void;
  onRemove: () => void;
  onClose: () => void;
}

const COLS = 4;

export function ArcanePickerPanel({
  equipmentType,
  currentArcaneName,
  onSelect,
  onRemove,
  onClose,
}: ArcanePickerPanelProps) {
  const { t } = useTranslation();
  const [search, setSearch] = useState('');
  const { data, loading } = useApi<{ items: Arcane[] }>(
    `/api/arcanes?equipment_type=${encodeURIComponent(equipmentType)}`,
  );
  const arcanes = data?.items || [];

  const filtered = arcanes.filter((a) => matchesLocalizedName(a, search));

  const scrollRef = useRef<HTMLDivElement>(null);
  const [cardScale, setCardScale] = useState<number>(0);

  const measure = useCallback(() => {
    if (!scrollRef.current) return;
    const width = scrollRef.current.clientWidth;
    if (width > 0) {
      setCardScale(width / (COLS * DEFAULT_ARCANE_LAYOUT.cardWidth));
    }
  }, []);

  useLayoutEffect(() => {
    measure();
  }, [measure]);

  useEffect(() => {
    if (!scrollRef.current) return undefined;
    const observer = new ResizeObserver(measure);
    observer.observe(scrollRef.current);
    return () => observer.disconnect();
  }, [measure]);

  return (
    <div className="mod-builder-side-panel flex min-h-0 flex-col">
      <div className="mb-3 flex items-center justify-between">
        <div>
          <h2 className="text-foreground text-lg font-semibold">{t('builder.arcanes')}</h2>
          {currentArcaneName && (
            <p className="text-muted text-xs">
              {t('builder.current')} <span className="text-accent">{currentArcaneName}</span>
            </p>
          )}
        </div>
        <button
          onClick={onClose}
          className="border-glass-border text-muted hover:bg-glass-hover hover:text-foreground rounded-ui border px-[var(--pad-control-sm-x)] py-[var(--pad-control-sm-y)] text-xs transition-[color,background-color,border-color] duration-200"
        >
          {t('builder.backToMods')}
        </button>
      </div>

      <input
        id="armory-arcane-picker-search"
        name="search"
        type="search"
        autoComplete="off"
        aria-label={t('builder.searchArcanes')}
        placeholder={t('builder.searchArcanesPlaceholder')}
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        className="form-input mb-3"
        autoFocus
      />

      <div className="text-muted mb-2 text-xs">
        {filtered.length} {t('builder.arcanesAvailable')}
      </div>

      <div ref={scrollRef} className="custom-scroll max-h-[calc(100vh-420px)] overflow-y-auto">
        {loading && <p className="text-muted text-sm">{t('builder.loadingArcanes')}</p>}
        {!loading && filtered.length === 0 && (
          <p className="text-muted text-sm">{t('builder.noArcanes')}</p>
        )}
        <div className="grid grid-cols-4">
          {cardScale > 0 && !loading && filtered.length > 0 && (
            <>
              {!search && (
                <div
                  onClick={onRemove}
                  draggable
                  onDragStart={(e) => {
                    e.dataTransfer.setData(
                      'application/arcane',
                      JSON.stringify({ __remove: true }),
                    );
                    e.dataTransfer.effectAllowed = 'move';
                    const el = e.currentTarget;
                    const clone = el.cloneNode(true) as HTMLElement;
                    clone.style.position = 'fixed';
                    clone.style.top = '-9999px';
                    clone.style.left = '-9999px';
                    clone.style.zIndex = '-1';
                    clone.style.pointerEvents = 'none';
                    document.body.appendChild(clone);
                    const rect = el.getBoundingClientRect();
                    e.dataTransfer.setDragImage(clone, rect.width / 2, rect.height / 2);
                    requestAnimationFrame(() => document.body.removeChild(clone));
                  }}
                  className="cursor-grab"
                >
                  <ArcaneCardPreview
                    layout={{ ...DEFAULT_ARCANE_LAYOUT, scale: cardScale }}
                    rarity="empty"
                    arcaneArt=""
                    arcaneName={t('common.remove')}
                    rank={0}
                    maxRank={0}
                  />
                </div>
              )}
              {filtered.map((arcane) => (
                <ArcanePickerCard
                  key={arcane.unique_name}
                  arcane={arcane}
                  scale={cardScale}
                  onClick={() => onSelect(arcane)}
                />
              ))}
            </>
          )}
        </div>
      </div>
    </div>
  );
}

function ArcanePickerCard({
  arcane,
  scale,
  onClick,
}: {
  arcane: Arcane;
  scale: number;
  onClick: () => void;
}) {
  const locale = useLocale();
  const desc = getArcaneDescription(arcane, undefined, locale);
  const cardRef = useRef<HTMLDivElement>(null);
  const maxRank = getMaxRank(arcane);

  const handleDragStart = (e: React.DragEvent) => {
    e.dataTransfer.setData('application/arcane', JSON.stringify(arcane));
    e.dataTransfer.effectAllowed = 'move';
    if (cardRef.current) {
      const el = cardRef.current;
      const clone = el.cloneNode(true) as HTMLElement;
      clone.style.position = 'fixed';
      clone.style.top = '-9999px';
      clone.style.left = '-9999px';
      clone.style.zIndex = '-1';
      clone.style.pointerEvents = 'none';
      document.body.appendChild(clone);
      const rect = el.getBoundingClientRect();
      e.dataTransfer.setDragImage(clone, rect.width / 2, rect.height / 2);
      requestAnimationFrame(() => document.body.removeChild(clone));
    }
  };

  const tooltipContent = desc ? (
    <>
      <div className="text-foreground mb-1 text-xs font-semibold">
        {localizedName(arcane, locale)}
      </div>
      <div className="text-muted text-[10px] leading-tight">
        <DamageTypeInlineText text={desc} iconSize={12} />
      </div>
      {arcane.rarity && <div className="text-muted/50 mt-1 text-[9px]">{arcane.rarity}</div>}
    </>
  ) : null;

  return (
    <GlassTooltip content={tooltipContent} disabled={!desc}>
      <div
        ref={cardRef}
        onClick={onClick}
        draggable
        onDragStart={handleDragStart}
        className="cursor-grab"
      >
        <ArcaneCardPreview
          layout={{ ...DEFAULT_ARCANE_LAYOUT, scale }}
          rarity={normalizeArcaneRarity(arcane.rarity)}
          arcaneArt={arcane.image_path ? `/images${arcane.image_path}` : ''}
          arcaneName={localizedName(arcane, locale)}
          rank={maxRank}
          maxRank={maxRank}
        />
      </div>
    </GlassTooltip>
  );
}
