import { apiFetch, MaterialSymbol } from '@dark-avian-labs/ui';
import {
  cycleTriFilter,
  matchesAnyTriFilter,
  matchesTriFilter,
  triFilterState,
  type TriFilterMap,
} from '@dark-avian-labs/wor-assets/triFilter';
import {
  CLASS_DISPLAY_NAMES,
  FACTION_DISPLAY_NAMES,
  FACTIONS,
  FILTER_STAR_RARITY_LABELS,
  FILTER_STAR_RATINGS,
  SLOT_LABELS,
  HERO_CLASSES,
  gearSetBadgeSrc,
  type GearSlot,
} from '@shared/catalog';
import { computeFinalStats } from '@shared/formulas';
import { loadoutStatBag } from '@shared/pieceStats';
import { SET_BY_KEY } from '@shared/sets';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { FilterIconButton } from '../../components/ui/FilterIconButton';
import { FieldSelect } from './FieldSelect';
import { EmptySlotTile, GearTile, type GearView } from './GearTile';
import { Inventory } from './Inventory';
import { ArtifactPortrait, OutfitStatsList, gearToPieceInput, heroBase } from './tabShared';
import type { ArtifactView, HeroRow } from './types';
import { STAR_ICONS, WorIcon, classIconSrc, factionIconSrc, renderStars } from './worIcons';

const sides: GearSlot[][] = [
  ['weapon', 'armor'],
  ['bangle', 'amulet', 'ring'],
];
function groups(gear: GearView[]) {
  return sides.map((slots) => {
    const pieces = slots.map((slot) => gear.find((piece) => piece.slot === slot));
    const keys = pieces.flatMap((piece) => (piece ? [piece.set_key] : []));
    const key = keys.find((k) => keys.filter((v) => v === k).length > 1) ?? keys[0];
    const count = keys.filter((k) => k === key).length;
    return {
      slots,
      pieces,
      set: key ? SET_BY_KEY[key] : null,
      count,
      complete: count === slots.length,
    };
  });
}
type EquippedHero = HeroRow & {
  id: string;
  pieces: GearView[];
  artifact?: ArtifactView;
  incomplete: boolean;
};

export function EquipmentTab({
  heroes,
  gear,
  artifacts,
  onSaved,
  initialHero,
  onOptimize,
}: {
  heroes: HeroRow[];
  gear: GearView[];
  artifacts: ArtifactView[];
  onSaved: () => Promise<void>;
  initialHero?: string;
  onOptimize: (slug: string) => void;
}) {
  const { t } = useTranslation();
  const [classFilter, setClassFilter] = useState<TriFilterMap>({});
  const [factionFilter, setFactionFilter] = useState<TriFilterMap>({});
  const [rarityFilter, setRarityFilter] = useState<TriFilterMap>({});
  const [search, setSearch] = useState('');
  const [incomplete, setIncomplete] = useState(false);
  const roster = useMemo(() => {
    const byHero = new Map<string, GearView[]>();
    for (const piece of gear) {
      const slug = piece.equipped_hero_slug;
      if (slug) byHero.set(slug, [...(byHero.get(slug) ?? []), piece]);
    }
    const worn = new Map(artifacts.map((a) => [a.equipped_hero_slug, a]));
    return heroes.flatMap((hero) => {
      const pieces = byHero.get(hero.slug) ?? [],
        artifact = worn.get(hero.slug);
      return pieces.length || artifact
        ? [{ ...hero, id: hero.slug, pieces, artifact, incomplete: pieces.length < 5 || !artifact }]
        : [];
    });
  }, [heroes, gear, artifacts]);
  const sorted = useMemo(
    () => artifacts.slice().sort((a, b) => a.name.localeCompare(b.name) || a.id - b.id),
    [artifacts],
  );
  const query = search.trim().toLowerCase();
  const shown = roster.filter(
    (hero) =>
      (!incomplete || hero.incomplete) &&
      hero.name.toLowerCase().includes(query) &&
      matchesTriFilter(hero.class, classFilter) &&
      matchesAnyTriFilter([hero.faction, hero.faction_secondary], factionFilter) &&
      matchesTriFilter(hero.star_rating, rarityFilter),
  );
  return (
    <div className="equipment">
      <Inventory<EquippedHero>
        kind="equipment"
        initialId={initialHero}
        items={shown}
        total={roster.length}
        empty={t('equipment.empty')}
        reset={() => {
          setSearch('');
          setIncomplete(false);
          setClassFilter({});
          setFactionFilter({});
          setRarityFilter({});
        }}
        toolbar={
          <div className="roster-search">
            <input
              type="search"
              className="form-input"
              placeholder={t('equipment.search')}
              aria-label={t('equipment.search')}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            <button
              className="stats-bar-toggle"
              aria-pressed={incomplete}
              onClick={() => setIncomplete(!incomplete)}
            >
              <MaterialSymbol name={incomplete ? 'check' : 'close'} />
              {t('equipment.incomplete')}
            </button>
          </div>
        }
        filters={
          <>
            <div className="filter-group">
              <span className="filter-label">{t('filters.class')}:</span>
              {HERO_CLASSES.map((heroClass) => (
                <FilterIconButton
                  key={heroClass}
                  state={triFilterState(classFilter, heroClass)}
                  label={CLASS_DISPLAY_NAMES[heroClass]}
                  onClick={() => setClassFilter((previous) => cycleTriFilter(previous, heroClass))}
                >
                  <WorIcon
                    className="invert-on-light"
                    src={classIconSrc(heroClass)}
                    alt={CLASS_DISPLAY_NAMES[heroClass]}
                    size={24}
                  />
                </FilterIconButton>
              ))}
            </div>
            <div className="filter-group">
              <span className="filter-label">{t('filters.rarity')}:</span>
              {FILTER_STAR_RATINGS.map((stars) => {
                const iconSrc = STAR_ICONS[`star${stars}`];
                return (
                  <FilterIconButton
                    key={stars}
                    state={triFilterState(rarityFilter, String(stars))}
                    label={t('filters.rarityLabel', { rarity: FILTER_STAR_RARITY_LABELS[stars] })}
                    onClick={() =>
                      setRarityFilter((previous) => cycleTriFilter(previous, String(stars)))
                    }
                  >
                    {iconSrc ? (
                      <img
                        src={iconSrc}
                        alt={t('stars', { count: stars })}
                        width={24}
                        height={24}
                      />
                    ) : (
                      <span aria-hidden="true">{stars}★</span>
                    )}
                  </FilterIconButton>
                );
              })}
            </div>
            <div className="filter-group">
              <span className="filter-label">{t('filters.faction')}:</span>
              {FACTIONS.filter((faction) => faction !== 'unaffiliated').map((faction) => (
                <FilterIconButton
                  key={faction}
                  state={triFilterState(factionFilter, faction)}
                  label={FACTION_DISPLAY_NAMES[faction]}
                  onClick={() => setFactionFilter((previous) => cycleTriFilter(previous, faction))}
                >
                  <WorIcon
                    src={factionIconSrc(faction)}
                    alt={FACTION_DISPLAY_NAMES[faction]}
                    size={24}
                  />
                </FilterIconButton>
              ))}
            </div>
          </>
        }
        renderTile={(hero) => (
          <>
            <div className="equipment-card">
              {hero.portrait_path && (
                <img
                  className="equipment-card__art"
                  src={hero.portrait_path}
                  alt=""
                  onError={(e) => (e.currentTarget.hidden = true)}
                />
              )}
              <WorIcon
                className="hero-emblem invert-on-light"
                src={classIconSrc(hero.class)}
                alt={CLASS_DISPLAY_NAMES[hero.class]}
                size={48}
              />
              {hero.incomplete && (
                <span className="equipment-missing" title={t('equipment.incomplete')}>
                  {hero.pieces.length + Number(!!hero.artifact)}/6
                </span>
              )}
              {groups(hero.pieces).map(
                ({ set, complete, count, slots }, i) =>
                  set && (
                    <img
                      key={set.key}
                      className={'equipment-card__set ' + (i ? 'is-right' : 'is-left')}
                      data-complete={complete}
                      src={gearSetBadgeSrc(set.key)}
                      alt={set.name + ' ' + count + '/' + slots.length}
                    />
                  ),
              )}
              <span className="equipment-card__stars">
                {renderStars(hero.star_rating, hero.is_lord ? 'star6' : undefined)}
              </span>
            </div>
            <span className="equipment-figure__name">{hero.name}</span>
          </>
        )}
        renderDetails={(hero) => (
          <HeroEquipment
            key={hero.artifact?.id ?? 'empty'}
            hero={hero}
            artifacts={sorted}
            onSaved={onSaved}
            onOptimize={onOptimize}
          />
        )}
      />
    </div>
  );
}

function HeroEquipment({
  hero,
  artifacts,
  onSaved,
  onOptimize,
}: {
  hero: EquippedHero;
  artifacts: ArtifactView[];
  onSaved: () => Promise<void>;
  onOptimize: (slug: string) => void;
}) {
  const { t } = useTranslation();
  const current = String(hero.artifact?.id ?? '');
  const [id, select] = useState(current);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const artifact = artifacts.find((row) => String(row.id) === id);
  const pieces = hero.pieces.map(gearToPieceInput);
  const stats = computeFinalStats(heroBase(hero), loadoutStatBag(pieces, artifact));
  async function save() {
    setBusy(true);
    setError('');
    try {
      const response = await apiFetch('/api/heroes/' + hero.slug + '/artifact', {
        method: 'PATCH',
        body: JSON.stringify({ artifact_id: id ? Number(id) : null }),
      });
      if (!response.ok) {
        const body = await response.json().catch(() => null);
        setError(body?.error ?? t('page.errors.saveArtifact'));
        return;
      }
      await onSaved();
    } catch {
      setError(t('page.errors.saveArtifact'));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="hero-equipment">
      <div className="hero-summary">
        {hero.portrait_path && (
          <img src={hero.portrait_path} alt="" onError={(e) => (e.currentTarget.hidden = true)} />
        )}
        <div>
          <h2 id="inspector-name">{hero.name}</h2>
          <p className="text-muted text-sm">
            {CLASS_DISPLAY_NAMES[hero.class]} · {FACTION_DISPLAY_NAMES[hero.faction]}
            {hero.faction_secondary && ' / ' + FACTION_DISPLAY_NAMES[hero.faction_secondary]}
          </p>
        </div>
      </div>
      <div className="hero-slots">
        {groups(hero.pieces).map(({ slots, pieces, set, count, complete }) => (
          <div key={slots[0]} className="hero-group">
            <div>
              {slots.map((slot, i) => {
                const piece = pieces[i];
                return piece ? (
                  <GearTile key={slot} gear={piece} size={48} showEquipped={false} />
                ) : (
                  <EmptySlotTile key={slot} slot={slot} size={48} />
                );
              })}
            </div>
            <span className={complete ? 'text-success' : 'text-muted'}>
              {set
                ? set.name + ' ' + count + '/' + slots.length
                : slots.map((slot) => SLOT_LABELS[slot]).join(' / ')}
            </span>
          </div>
        ))}
      </div>
      <div className="hero-artifact">
        {artifact ? (
          <ArtifactPortrait
            title={artifact.name}
            src={artifact.portrait_path}
            size={48}
            promotion={artifact.promotion}
            rarity={artifact.rarity}
            starRating={artifact.star_rating}
          />
        ) : (
          <div className="gear-tile gear-tile--empty size-12" />
        )}
        <FieldSelect
          label={t('equipment.artifact')}
          className="min-w-0 flex-1"
          value={id}
          onChange={(v) => {
            select(v);
            setError('');
          }}
          options={[
            { value: '', label: t('common.none') },
            ...artifacts.map((row) => ({
              value: String(row.id),
              label:
                row.name +
                ' +' +
                row.level +
                (row.equipped_hero_slug && row.equipped_hero_slug !== hero.slug
                  ? ' · ' + (row.equipped_hero_name ?? row.equipped_hero_slug)
                  : ''),
            })),
          ]}
        />
      </div>
      {error && (
        <p role="alert" className="text-danger text-sm">
          {error}
        </p>
      )}
      <OutfitStatsList
        stats={stats}
        baseline={
          id !== current
            ? computeFinalStats(heroBase(hero), loadoutStatBag(pieces, hero.artifact))
            : undefined
        }
      />
      {id === current ? (
        <button className="btn btn-accent" onClick={() => onOptimize(hero.slug)}>
          <MaterialSymbol name="checkroom" />
          {t('equipment.optimize')}
        </button>
      ) : (
        <div className="flex gap-2">
          <button
            disabled={busy}
            className="btn btn-secondary"
            onClick={() => {
              select(current);
              setError('');
            }}
          >
            {t('common.cancel')}
          </button>
          <button disabled={busy} className="btn btn-accent flex-1" onClick={() => void save()}>
            {t('common.save')}
          </button>
        </div>
      )}
    </div>
  );
}
