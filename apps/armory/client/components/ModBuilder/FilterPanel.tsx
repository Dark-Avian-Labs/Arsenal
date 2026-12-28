import { MaterialSymbol, useLocale } from '@dark-avian-labs/ui';
import {
  memo,
  useState,
  useMemo,
  useRef,
  useEffect,
  useLayoutEffect,
  useCallback,
  useDeferredValue,
} from 'react';
import { useTranslation } from 'react-i18next';

import { useModCatalog } from '../../hooks/useModCatalog';
import type { Mod, ModRarity, EquipmentType } from '../../types/warframe';
import { getModTypesForEquipment, NO_MOD_TYPES_FOR_EQUIPMENT } from '../../utils/equipmentModTypes';
import { localizedName } from '../../utils/localizedText';
import { filterCompatibleMods, isModLockedOut, isPostureMod } from '../../utils/modFiltering';
import { isWeaponExilusMod } from '../../utils/modMetadata';
import { createRivenPlaceholderMod, getRivenWeaponType } from '../../utils/riven';
import {
  augmentExaltedStanceModForDisplay,
  getRequiredExaltedStanceName,
} from '../../utils/specialItems';
import { countEquippedUmbraSetModsFromModList } from '../../utils/umbraSet';
import { ModCard, CardPreview, DEFAULT_LAYOUT } from '../ModCard';

interface FilterPanelProps {
  equipmentType: EquipmentType;
  equipment?: {
    unique_name: string;
    name: string;
    product_category?: string;
    image_path?: string;
  };
  equippedMods: Mod[];
  preview?: { mod: Mod; remaining: number };
  replacing?: Mod;
  onPreview: (mod: Mod | null) => void;
  onModSelect: (mod: Mod) => void;
  onModRemove?: () => void;
  targetSlotType?: 'general' | 'aura' | 'stance' | 'exilus' | 'posture';
  active?: boolean;
  searchResetKey?: number;
}

function getSyntheticSpecialItemStanceMods(
  equipmentType: EquipmentType,
  equipment: FilterPanelProps['equipment'],
  mods: Mod[],
): Mod[] {
  if (equipmentType !== 'melee' || !equipment?.name) {
    return [];
  }

  const normalizedEquipmentName = equipment.name.trim().toLowerCase();
  const stanceName = getRequiredExaltedStanceName(equipment.name);
  if (!stanceName) {
    return [];
  }

  const hasExistingStance = mods.some((mod) => {
    return (
      (mod.type || '').toUpperCase() === 'STANCE' &&
      mod.name.trim().toLowerCase() === stanceName.toLowerCase()
    );
  });
  if (hasExistingStance) {
    return [];
  }

  const syntheticUniqueName = `/Synthetic/SpecialItems/Stances/${normalizedEquipmentName.replace(/\s+/g, '-')}`;
  return [
    augmentExaltedStanceModForDisplay(
      {
        unique_name: syntheticUniqueName,
        name: stanceName,
        type: 'STANCE',
        compat_name: equipment.name,
        rarity: 'COMMON',
        base_drain: 0,
        fusion_limit: 5,
      },
      equipment.image_path,
    ),
  ];
}

const RARITIES: { value: ModRarity | 'ALL'; label: string }[] = [
  { value: 'ALL', label: 'All' },
  { value: 'COMMON', label: 'Common' },
  { value: 'UNCOMMON', label: 'Uncommon' },
  { value: 'RARE', label: 'Rare' },
  { value: 'LEGENDARY', label: 'Legendary' },
];

function isImportedRivenPlaceholder(mod: Mod): boolean {
  return /\bRiven Mod$/i.test(mod.name) && (mod.type || '').toUpperCase() !== 'RIVEN';
}

function getModSearchHaystack(mod: Mod): string {
  const parts: string[] = [mod.name];
  // German users may search by the German name; matching stays on top of the English data.
  if (mod.name_de) parts.push(mod.name_de);
  const raw = mod.description?.trim();
  if (raw) {
    try {
      const parsed = JSON.parse(raw) as unknown;
      if (Array.isArray(parsed)) {
        for (const entry of parsed) {
          if (typeof entry === 'string') {
            parts.push(entry);
          }
        }
      } else {
        parts.push(raw);
      }
    } catch {
      parts.push(raw);
    }
  }
  return parts.join('\n');
}

function getRivenArtNameForType(equipmentType: EquipmentType): string | null {
  switch (equipmentType) {
    case 'primary':
      return 'Rifle Riven Mod';
    case 'secondary':
      return 'Pistol Riven Mod';
    case 'melee':
      return 'Melee Riven Mod';
    case 'archgun':
      return 'Archgun Riven Mod';
    default:
      return null;
  }
}

function cleanupDragCloneOnEnd(sourceEl: HTMLElement, clone: HTMLElement): void {
  let cleaned = false;

  const cleanup = () => {
    if (cleaned) return;
    cleaned = true;

    if (clone.parentNode) {
      clone.parentNode.removeChild(clone);
    }
  };

  sourceEl.addEventListener('dragend', cleanup, { once: true });
}

export function FilterPanel({
  equipmentType,
  equipment,
  equippedMods,
  preview,
  replacing,
  onPreview,
  onModSelect,
  onModRemove,
  targetSlotType,
  active = true,
  searchResetKey = 0,
}: FilterPanelProps) {
  const { t } = useTranslation();
  const locale = useLocale();
  const dragging = useRef(false);
  const [touch, setTouch] = useState(false);
  const previewMod = useCallback(
    (mod: Mod | null) => {
      if (!dragging.current) onPreview(mod);
    },
    [onPreview],
  );
  const [search, setSearch] = useState('');

  useEffect(() => {
    if (searchResetKey > 0) setSearch('');
  }, [searchResetKey]);
  const [rarity, setRarity] = useState<ModRarity | 'ALL'>('ALL');
  const [expandMods, setExpandMods] = useState(false);
  const [showLockedOut, setShowLockedOut] = useState(false);

  useEffect(() => {
    onPreview(null);
  }, [search, rarity, showLockedOut, expandMods, onPreview]);
  const scrollRef = useRef<HTMLDivElement>(null);
  const [cardScale, setCardScale] = useState<number>(0);
  const [columns, setColumns] = useState(2);

  const measure = useCallback(() => {
    if (!scrollRef.current) return;
    const width = scrollRef.current.clientWidth;
    if (width > 0) {
      const count = Math.max(2, Math.round(width / 160));
      setColumns(count);
      setCardScale(width / (count * DEFAULT_LAYOUT.cardWidth));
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

  useEffect(() => {
    if (active) {
      requestAnimationFrame(measure);
    }
  }, [active, measure]);

  const modTypes = getModTypesForEquipment(equipmentType);
  const { data, loading } = useModCatalog(
    modTypes !== NO_MOD_TYPES_FOR_EQUIPMENT
      ? `/api/mods?types=${encodeURIComponent(modTypes)}`
      : null,
  );
  const rawMods = data?.items || [];
  const importedRivenMods = useMemo(() => rawMods.filter(isImportedRivenPlaceholder), [rawMods]);
  const baseMods = useMemo(
    () => rawMods.filter((mod) => !isImportedRivenPlaceholder(mod)),
    [rawMods],
  );
  const allMods = useMemo(() => {
    const syntheticStanceMods = getSyntheticSpecialItemStanceMods(
      equipmentType,
      equipment,
      baseMods,
    );
    if (syntheticStanceMods.length === 0) {
      return baseMods;
    }
    return [...baseMods, ...syntheticStanceMods];
  }, [baseMods, equipmentType, equipment]);

  const searchHaystacks = useMemo(
    () => new Map(allMods.map((mod) => [mod, getModSearchHaystack(mod).toLowerCase()])),
    [allMods],
  );
  const deferredSearch = useDeferredValue(search);

  const { compatible, lockedOut } = useMemo(() => {
    const compatMods = filterCompatibleMods(allMods, equipmentType, equipment);

    let slotFiltered = compatMods;
    if (targetSlotType === 'aura') {
      slotFiltered = compatMods.filter((m) => (m.type || '').toUpperCase() === 'AURA');
    } else if (targetSlotType === 'stance') {
      slotFiltered = compatMods.filter(
        (m) => (m.type || '').toUpperCase() === 'STANCE' && !isPostureMod(m),
      );
    } else if (targetSlotType === 'posture') {
      slotFiltered = compatMods.filter(
        (m) => (m.type || '').toUpperCase() === 'STANCE' && isPostureMod(m),
      );
    } else if (targetSlotType === 'exilus') {
      slotFiltered = compatMods.filter((m) => isWeaponExilusMod(m));
    } else if (targetSlotType) {
      slotFiltered = compatMods.filter((m) => {
        const t = (m.type || '').toUpperCase();
        return t !== 'AURA' && t !== 'STANCE';
      });
    }

    const query = deferredSearch.trim().toLowerCase();
    const textFiltered = slotFiltered.filter((mod) => {
      if (rarity !== 'ALL' && mod.rarity !== rarity) return false;
      if (query && !searchHaystacks.get(mod)?.includes(query)) return false;
      return true;
    });

    const available: Mod[] = [];
    const locked: Mod[] = [];
    const others = equippedMods.filter((m) => m !== replacing);
    for (const mod of textFiltered) {
      if (mod.unique_name === replacing?.unique_name) continue;
      if (isModLockedOut(mod, others)) {
        locked.push(mod);
      } else {
        available.push(mod);
      }
    }

    return { compatible: available, lockedOut: locked };
  }, [
    allMods,
    searchHaystacks,
    equipmentType,
    equipment,
    equippedMods,
    replacing,
    targetSlotType,
    rarity,
    deferredSearch,
  ]);

  const displayMods = showLockedOut ? [...compatible, ...lockedOut] : compatible;
  const lockedOutSet = useMemo(() => new Set(lockedOut), [lockedOut]);
  const umbraSetEquippedCount = useMemo(
    () => countEquippedUmbraSetModsFromModList(equippedMods),
    [equippedMods],
  );
  const handleModPick = useCallback(
    (mod: Mod, locked: boolean) => {
      if (!locked) {
        onModSelect(mod);
        setSearch('');
      }
    },
    [onModSelect],
  );
  const rivenWeaponType = getRivenWeaponType(equipmentType, equipment?.name);
  const canShowRivenPlaceholder = !targetSlotType || targetSlotType === 'general';
  const rivenArt = useMemo(() => {
    const preferredName = getRivenArtNameForType(equipmentType);
    if (preferredName) {
      const preferred = importedRivenMods.find(
        (mod) => mod.name === preferredName && !!mod.image_path,
      );
      if (preferred?.image_path) return preferred.image_path;
    }
    return importedRivenMods.find((mod) => !!mod.image_path)?.image_path;
  }, [equipmentType, importedRivenMods]);
  const rivenPlaceholderMod = useMemo(() => createRivenPlaceholderMod(rivenArt), [rivenArt]);

  return (
    <div className="mod-builder-side-panel flex min-h-0 flex-col">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-foreground text-lg font-semibold">{t('builder.mods')}</h2>
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => setShowLockedOut((v) => !v)}
            aria-pressed={showLockedOut}
            className="border-glass-border text-muted hover:border-glass-border-hover hover:bg-glass-hover hover:text-foreground rounded-ui inline-flex items-center gap-[var(--gap-icon)] border px-[var(--pad-control-sm-x)] py-[var(--pad-control-sm-y)] text-xs transition-[color,background-color,border-color] duration-200"
            title={t('builder.toggleLocked')}
          >
            <span
              className={`rounded-ui-sm inline-flex h-4 w-4 items-center justify-center text-[10px] font-bold transition-colors ${
                showLockedOut
                  ? 'bg-success/20 text-success hover:bg-success/30'
                  : 'bg-muted/10 text-muted/40 hover:bg-muted/20'
              }`}
              aria-hidden="true"
            >
              {showLockedOut ? (
                <MaterialSymbol name="check" filled style={{ fontSize: 12 }} />
              ) : (
                <MaterialSymbol name="close" style={{ fontSize: 12 }} />
              )}
            </span>
            {t('builder.showLocked')}
          </button>
          <button
            type="button"
            onClick={() => setExpandMods((v) => !v)}
            aria-pressed={expandMods}
            className="border-glass-border text-muted hover:border-glass-border-hover hover:bg-glass-hover hover:text-foreground rounded-ui inline-flex items-center gap-[var(--gap-icon)] border px-[var(--pad-control-sm-x)] py-[var(--pad-control-sm-y)] text-xs transition-[color,background-color,border-color] duration-200"
            title={t('builder.toggleExpanded')}
          >
            <span
              className={`rounded-ui-sm inline-flex h-4 w-4 items-center justify-center text-[10px] font-bold transition-colors ${
                expandMods
                  ? 'bg-success/20 text-success hover:bg-success/30'
                  : 'bg-muted/10 text-muted/40 hover:bg-muted/20'
              }`}
              aria-hidden="true"
            >
              {expandMods ? (
                <MaterialSymbol name="check" filled style={{ fontSize: 12 }} />
              ) : (
                <MaterialSymbol name="close" style={{ fontSize: 12 }} />
              )}
            </span>
            {t('builder.expand')}
          </button>
        </div>
      </div>

      <div className="relative mb-3">
        <input
          id="armory-mod-filter-search"
          name="search"
          type="text"
          role="searchbox"
          enterKeyHint="search"
          autoComplete="off"
          aria-label={t('builder.searchMods')}
          placeholder={t('builder.searchModsPlaceholder')}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="form-input w-full pr-8"
        />
        {search && (
          <button
            type="button"
            onClick={() => setSearch('')}
            aria-label={t('builder.clearModSearch')}
            className="text-muted hover:bg-glass-hover hover:text-foreground absolute top-1/2 right-2 flex h-5 w-5 -translate-y-1/2 items-center justify-center rounded-full text-xs transition-colors"
          >
            <MaterialSymbol name="close" style={{ fontSize: 14 }} />
          </button>
        )}
      </div>

      <div className="mb-3 flex flex-wrap gap-1">
        {RARITIES.map((r) => (
          <button
            key={r.value}
            onClick={() => setRarity(r.value)}
            type="button"
            className={`rounded-ui px-[var(--pad-control-sm-x)] py-[var(--pad-control-sm-y)] text-xs transition-[color,background-color,border-color] duration-200 ${
              rarity === r.value
                ? 'bg-accent-weak text-accent'
                : 'text-muted hover:bg-glass-hover hover:text-foreground'
            }`}
          >
            {r.label}
          </button>
        ))}
      </div>

      <div className="text-muted mb-2 space-y-1.5 text-xs">
        <div>
          {compatible.length} {t('builder.available')}
          {lockedOut.length > 0 && (
            <span className="text-warning ml-1">
              ({lockedOut.length} {t('builder.lockedOut')}
            </span>
          )}
          {(search || rarity !== 'ALL') && ' (filtered)'}
        </div>
        {targetSlotType && targetSlotType !== 'general' ? (
          <div className="bg-accent-weak/20 text-accent rounded-ui-sm px-[var(--pad-control-sm-x)] py-[var(--pad-control-sm-y)]">
            Showing {targetSlotType} mods
          </div>
        ) : null}
      </div>

      <div
        ref={scrollRef}
        onDragStartCapture={() => {
          dragging.current = true;
        }}
        onDragEndCapture={() => {
          dragging.current = false;
          onPreview(null);
        }}
        onPointerDownCapture={(e) => setTouch(e.pointerType === 'touch')}
        className="custom-scroll max-h-[max(260px,calc(100dvh-420px))] overflow-y-auto"
      >
        {loading && <p className="text-muted text-sm">{t('builder.loadingMods')}</p>}
        {!loading && displayMods.length === 0 && (
          <p className="text-muted text-sm">
            {allMods.length === 0 ? t('builder.noModsYet') : t('builder.noModsMatch')}
          </p>
        )}
        <div className="grid" style={{ gridTemplateColumns: `repeat(${columns},minmax(0,1fr))` }}>
          {cardScale > 0 && !loading && (displayMods.length > 0 || !!rivenWeaponType) && (
            <>
              {!search && (
                <div
                  onClick={onModRemove}
                  draggable
                  onDragStart={(e) => {
                    e.dataTransfer.setData('application/json', JSON.stringify({ __remove: true }));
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
                    cleanupDragCloneOnEnd(el, clone);
                  }}
                  className="cursor-grab"
                >
                  <CardPreview
                    layout={{ ...DEFAULT_LAYOUT, scale: cardScale }}
                    rarity="Empty"
                    polarity=""
                    modArt=""
                    modName="Remove"
                    modType=""
                    modDescription=""
                    drain={0}
                    rank={0}
                    maxRank={0}
                    collapsed={!expandMods}
                  />
                </div>
              )}
              {rivenWeaponType && canShowRivenPlaceholder && !search && (
                <div
                  onClick={() => onModSelect(rivenPlaceholderMod)}
                  draggable
                  onDragStart={(e) => {
                    e.dataTransfer.setData('application/json', JSON.stringify(rivenPlaceholderMod));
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
                    cleanupDragCloneOnEnd(el, clone);
                  }}
                  className="cursor-grab"
                >
                  <ModCard
                    mod={rivenPlaceholderMod}
                    rank={0}
                    draggable
                    scale={cardScale}
                    collapsed={!expandMods}
                  />
                </div>
              )}
              {displayMods.map((mod) => {
                const locked = lockedOutSet.has(mod);
                return (
                  <ModPickerCard
                    key={mod.unique_name}
                    mod={mod}
                    locked={locked}
                    expanded={expandMods}
                    scale={cardScale}
                    umbraSetEquippedCount={umbraSetEquippedCount}
                    onPreview={previewMod}
                    onPick={handleModPick}
                  />
                );
              })}
            </>
          )}
        </div>
      </div>
      {(replacing || preview) && (
        <div className="mod-preview border-glass-divider mt-2 flex min-h-11 items-center gap-2 border-t pt-2 text-xs">
          <div className="min-w-0 flex-1">
            <div className="truncate">
              {replacing && localizedName(replacing, locale)}
              {preview && (
                <span className="text-accent">
                  {' '}
                  {replacing ? '→ ' : ''}
                  {localizedName(preview.mod, locale)}
                </span>
              )}
            </div>
            {preview ? (
              <span className={preview.remaining < 0 ? 'text-danger' : 'text-muted'}>
                {t('builder.preview')} · {preview.remaining} {t('builder.remaining')}
              </span>
            ) : (
              <span className="text-muted">{t('builder.pickHint')}</span>
            )}
          </div>
          {touch && preview && (
            <>
              <button type="button" className="btn btn-secondary" onClick={() => onPreview(null)}>
                {t('common.cancel')}
              </button>
              <button
                type="button"
                className="btn btn-accent"
                onClick={() => handleModPick(preview.mod, false)}
              >
                {t('builder.equip')}
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
}

const ModPickerCard = memo(function ModPickerCard({
  mod,
  locked,
  expanded,
  scale,
  umbraSetEquippedCount,
  onPreview,
  onPick,
}: {
  onPreview: (mod: Mod | null) => void;
  mod: Mod;
  locked: boolean;
  expanded: boolean;
  scale: number;
  umbraSetEquippedCount: number;
  onPick: (mod: Mod, locked: boolean) => void;
}) {
  return (
    <div
      role="button"
      tabIndex={locked ? -1 : 0}
      aria-label={mod.name}
      aria-disabled={locked}
      onPointerEnter={(e) => {
        if (!locked && e.pointerType === 'mouse') onPreview(mod);
      }}
      onPointerLeave={(e) => {
        if (e.pointerType === 'mouse') onPreview(null);
      }}
      onFocus={() => {
        if (!locked) onPreview(mod);
      }}
      onBlur={(e) => {
        if (!(e.relatedTarget instanceof Element && e.relatedTarget.closest('.mod-preview')))
          onPreview(null);
      }}
      onKeyDown={(event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          onPick(mod, locked);
        }
      }}
      onClick={(event) => {
        if (locked) return;
        if ((event.nativeEvent as PointerEvent).pointerType === 'touch') {
          onPreview(mod);
          return;
        }
        onPick(mod, locked);
      }}
      className={`${locked ? 'cursor-not-allowed' : 'cursor-pointer'}`}
      style={{
        contentVisibility: 'auto',
        containIntrinsicSize: `auto ${DEFAULT_LAYOUT.cardWidth * scale}px ${
          (expanded ? DEFAULT_LAYOUT.cardHeight : DEFAULT_LAYOUT.collapsedHeight) * scale
        }px`,
      }}
    >
      <div className={expanded ? 'relative' : undefined}>
        <ModCard
          mod={mod}
          rank={mod.fusion_limit ?? 0}
          draggable={!locked}
          lockedOut={locked}
          scale={scale}
          umbraSetEquippedCount={umbraSetEquippedCount}
          collapsed={!expanded}
        />
      </div>
    </div>
  );
});
