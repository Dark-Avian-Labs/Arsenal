import { SelectDropdown } from '@dark-avian-labs/ui';
import {
  cycleTriFilter,
  matchesTriFilter,
  triFilterState,
  type TriFilterMap,
} from '@dark-avian-labs/wor-assets/triFilter';
import {
  GEAR_SLOTS,
  GEAR_STAT_LABELS,
  SLOT_LABELS,
  FACTION_DISPLAY_NAMES,
  type FactionKey,
  gearEmptySlotSrc,
  gearSetBadgeSrc,
  outOfRangeGearLabels,
} from '@shared/catalog';
import { GEAR_RANKS, KEEP_RULES, rateGear } from '@shared/gearRating';
import { REROLL_TOOLS, suggestReroll, type RerollToolId } from '@shared/gearReroll';
import { compareInventoryGear, compareRatedGear } from '@shared/gearSort';
import { ALL_SETS, SET_BY_KEY, setsSortedByTier } from '@shared/sets';
import { availableTools } from '@shared/workshop';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { FilterIconButton } from '../../components/ui/FilterIconButton';
import { gearSubstats, StatGauge, GearMainStat, GearTile, type GearView } from './GearTile';
import { Inventory } from './Inventory';

export function GearTab({
  gear,
  onAdd,
  onEdit,
  onDelete,
  onWorkshop,
}: {
  gear: GearView[];
  onWorkshop: (id: number, tool: RerollToolId) => void;
  onDelete: (id: number) => Promise<void>;
  onAdd: () => void;
  onEdit: (piece: GearView) => void;
}) {
  const { t } = useTranslation();
  const [slotFilter, setSlotFilter] = useState<TriFilterMap>({});
  const [setFilter, setSetFilter] = useState('');
  const [mainFilter, setMainFilter] = useState('');
  const [subFilter, setSubFilter] = useState('');
  const [ratingFilter, setRatingFilter] = useState('');
  const [ruleFilter, setRuleFilter] = useState('');

  const [sort, setSort] = useState('');
  const rated = useMemo(() => gear.map((piece) => ({ ...piece, rating: rateGear(piece) })), [gear]);
  const filteredGear = useMemo(
    () =>
      rated
        .filter((piece) => {
          const { rating } = piece;
          if (!matchesTriFilter(piece.slot, slotFilter)) return false;
          if (setFilter && piece.set_key !== setFilter) return false;
          if (mainFilter && piece.main_stat !== mainFilter) return false;
          if (subFilter) {
            const stats = [piece.sub1_stat, piece.sub2_stat, piece.sub3_stat, piece.sub4_stat];
            if (!stats.includes(subFilter as GearView['main_stat'])) return false;
          }
          if (ratingFilter && rating.rank !== ratingFilter) return false;
          if (ruleFilter === 'none' && rating.ruleName != null) return false;
          if (ruleFilter && ruleFilter !== 'none' && rating.ruleName !== ruleFilter) return false;
          return true;
        })
        .sort(sort === 'rank' ? compareRatedGear : compareInventoryGear),
    [rated, sort, mainFilter, ratingFilter, ruleFilter, setFilter, slotFilter, subFilter],
  );

  return (
    <Inventory
      kind="gear"
      items={filteredGear}
      total={gear.length}
      onAdd={onAdd}
      onEdit={onEdit}
      onDelete={onDelete}
      reset={() => {
        setSlotFilter({});
        setSetFilter('');
        setMainFilter('');
        setSubFilter('');
        setRatingFilter('');
        setRuleFilter('');
        setSort('');
      }}
      filters={
        <>
          <div className="filter-group">
            <span className="filter-label">{t('filters.type')}:</span>
            {GEAR_SLOTS.map((slot) => (
              <FilterIconButton
                key={slot}
                state={triFilterState(slotFilter, slot)}
                label={SLOT_LABELS[slot]}
                onClick={() => setSlotFilter((previous) => cycleTriFilter(previous, slot))}
              >
                <img src={gearEmptySlotSrc(slot)} alt="" />
              </FilterIconButton>
            ))}
          </div>
          <SelectDropdown
            buttonAriaLabel={t('filters.set')}
            value={setFilter}
            options={[
              { value: '', label: t('filters.allSets') },
              ...setsSortedByTier(ALL_SETS).map((set) => ({
                value: set.key,
                label: set.name,
                iconSrc: gearSetBadgeSrc(set.key),
              })),
            ]}
            onChange={setSetFilter}
          />
          <SelectDropdown
            buttonAriaLabel={t('filters.main')}
            value={mainFilter}
            options={[
              { value: '', label: t('filters.anyMain') },
              ...Object.entries(GEAR_STAT_LABELS).map(([value, label]) => ({ value, label })),
            ]}
            onChange={setMainFilter}
          />
          <SelectDropdown
            buttonAriaLabel={t('filters.sub')}
            value={subFilter}
            options={[
              { value: '', label: t('filters.anySub') },
              ...Object.entries(GEAR_STAT_LABELS).map(([value, label]) => ({ value, label })),
            ]}
            onChange={setSubFilter}
          />
          <SelectDropdown
            buttonAriaLabel={t('filters.rating')}
            value={ratingFilter}
            options={[
              { value: '', label: t('inventory.rank') },
              ...GEAR_RANKS.map((rank) => ({ value: rank, label: rank })),
            ]}
            onChange={setRatingFilter}
          />
          <SelectDropdown
            buttonAriaLabel={t('filters.rule')}
            value={ruleFilter}
            options={[
              { value: '', label: t('filters.allRules') },
              { value: 'none', label: t('filters.noRule') },
              ...KEEP_RULES.map((rule) => ({ value: rule.name, label: rule.name })),
            ]}
            onChange={setRuleFilter}
          />
          <SelectDropdown
            buttonAriaLabel={t('inventory.sort')}
            value={sort}
            onChange={setSort}
            options={[
              { value: '', label: t('inventory.bag') },
              { value: 'rank', label: t('inventory.best') },
            ]}
          />
        </>
      }
      renderTile={(piece) => {
        const illegal = outOfRangeGearLabels(piece);
        return (
          <>
            <span className="gear-stamp__face">
              <GearTile gear={piece} size={88} hover={false} />
              <span className="gear-rating__rank gear-stamp__rank" data-rank={piece.rating.rank}>
                {piece.rating.rank}
              </span>
            </span>
            <span className="gear-stamp__caption gear-stamp__set">
              {SET_BY_KEY[piece.set_key]?.name ?? piece.set_key}
            </span>
            <span className="gear-stamp__caption gear-stamp__main">
              <GearMainStat
                stat={piece.main_stat}
                value={piece.main_value}
                bonus={piece.main_bonus}
              />
            </span>
            {!!illegal.length && (
              <span className="inventory-warning">
                {t('common.outOfRange', { labels: illegal.join(', ') })}
              </span>
            )}
          </>
        );
      }}
      renderDetails={(piece) => {
        const set = SET_BY_KEY[piece.set_key];
        const suggested = suggestReroll(piece);
        const tools = availableTools(piece);
        const saved = piece.workshop_plan ? JSON.parse(piece.workshop_plan).tool : null;
        const exclusive =
          piece.exclusive_hero_name ??
          (piece.exclusive_faction && FACTION_DISPLAY_NAMES[piece.exclusive_faction as FactionKey]);
        return (
          <>
            <div className="inventory-art">
              <GearTile gear={piece} size={116} hover={false} showEquipped={false} />
            </div>
            <div className="text-center">
              <h2 id="inspector-name">{set?.name ?? piece.set_key}</h2>
              <p className="text-muted text-sm capitalize">
                {SLOT_LABELS[piece.slot]}
                {set && ' · T' + set.tier}
                {piece.prefix !== 'none' && ' · ' + piece.prefix}
              </p>
            </div>
            <div className="inventory-rolls">
              <strong className="text-lg">
                <GearMainStat
                  stat={piece.main_stat}
                  value={piece.main_value}
                  bonus={piece.main_bonus}
                />
              </strong>
              {gearSubstats(piece).map((entry) => (
                <StatGauge key={entry.stat} {...entry} />
              ))}
            </div>
            <div className="flex items-center gap-3">
              <strong className="gear-rating__rank text-2xl" data-rank={piece.rating.rank}>
                {piece.rating.rank}
              </strong>
              <span className="text-sm">{piece.rating.ruleName ?? t('filters.noRule')}</span>
            </div>
            {(tools.length > 0 || saved) && (
              <div className="gear-workshop">
                <button
                  className="text-accent text-sm font-semibold"
                  onClick={() => onWorkshop(piece.id, saved ?? suggested[0]?.tool ?? tools[0])}
                >
                  {saved ? t('workshop.saved') : t('tabs.reroll')} →
                </button>
                {REROLL_TOOLS.filter((tool) => tools.includes(tool.id)).map((tool) => (
                  <button
                    key={tool.id}
                    title={tool.label}
                    aria-label={tool.label}
                    onClick={() => onWorkshop(piece.id, tool.id)}
                  >
                    {tool.icon ? <img width={30} height={30} src={tool.icon} alt="" /> : 'T2/3'}
                  </button>
                ))}
              </div>
            )}
            {exclusive && (
              <p className="text-sm">
                {t('wearer.exclusive')} · {exclusive}
              </p>
            )}
            {!!outOfRangeGearLabels(piece).length && (
              <p className="text-danger text-sm">
                {t('common.outOfRange', { labels: outOfRangeGearLabels(piece).join(', ') })}
              </p>
            )}
          </>
        );
      }}
    />
  );
}
