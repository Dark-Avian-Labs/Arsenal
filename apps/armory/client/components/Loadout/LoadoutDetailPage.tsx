import { MaterialSymbol } from '@dark-avian-labs/ui';
import { apiFetch } from '@dark-avian-labs/ui';
import { Fragment, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';

import { APP_PATHS, buildLoadoutPath, buildReadOnlyPath } from '../../app/paths';
import { useApi } from '../../hooks/useApi';
import { useModCatalog } from '../../hooks/useModCatalog';
import type { Warframe, Weapon, ModSlot, EquipmentType, StoredBuild } from '../../types/warframe';
import { extractArchonShardBonuses } from '../../utils/archonShardBonuses';
import {
  type EquipmentLookupRow,
  formatLoadoutSlotTypeLabel,
  getSlotTypeForBuild,
  loadoutRows,
} from '../../utils/buildCatalogCategory';
import { calculateWeaponDps } from '../../utils/damageCalc';
import { enrichBuildFromCatalog } from '../../utils/enrichBuildFromCatalog';
import { getModTypesForEquipment, NO_MOD_TYPES_FOR_EQUIPMENT } from '../../utils/equipmentModTypes';
import { linkifyPlainText } from '../../utils/linkifyText';
import { loadEquipmentLookup } from '../../utils/loadEquipmentLookup';
import { hydrateSlotsWithModCatalog } from '../../utils/modCatalogHydration';
import { parseStoredBuildFromApi } from '../../utils/parseStoredBuildFromApi';
import { calculateWarframeStats } from '../../utils/warframeCalc';
import type { ShardType } from '../ModBuilder/ArchonShardSlots';
import { EquipmentThumb } from '../shared/EquipmentThumb';
import { LoadoutSkeleton } from '../ui/skeletons';

type LookupRecord = Record<string, Record<string, unknown>>;

const WARFRAME_LIKE: EquipmentType[] = ['warframe', 'archwing', 'necramech', 'companion'];
const WEAPON_LIKE: EquipmentType[] = [
  'primary',
  'secondary',
  'melee',
  'archgun',
  'archmelee',
  'beast_claws',
];

function isWarframeLike(t: EquipmentType): boolean {
  return WARFRAME_LIKE.includes(t);
}

function isWeaponLike(t: EquipmentType): boolean {
  return WEAPON_LIKE.includes(t);
}

export function LoadoutDetailPage() {
  const { t } = useTranslation();
  const { loadoutId } = useParams<{ loadoutId: string }>();
  const shareTokenParam = useSearchParams()[0].get('token');
  const navigate = useNavigate();
  const [loadoutName, setLoadoutName] = useState('');
  const [loadoutDescription, setLoadoutDescription] = useState('');
  const [visibility, setVisibility] = useState<string>('private');
  const [isOwn, setIsOwn] = useState(false);
  const [shareToken, setShareToken] = useState<string | null>(null);
  const [linkCopied, setLinkCopied] = useState<boolean | null>(null);
  const [entries, setEntries] = useState<Array<{ slot_type: string; build: StoredBuild }>>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [equipmentLookup, setEquipmentLookup] = useState<LookupRecord>({});

  useEffect(() => {
    let alive = true;
    void loadEquipmentLookup().then((nextLookup) => {
      if (!alive) return;
      setEquipmentLookup(nextLookup as LookupRecord);
      return undefined;
    });
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    if (!loadoutId) return;
    let alive = true;
    void (async () => {
      setLoading(true);
      setError(null);
      try {
        const tokenQuery = shareTokenParam ? `?token=${encodeURIComponent(shareTokenParam)}` : '';
        const res = await apiFetch(`/api/loadouts/${encodeURIComponent(loadoutId)}${tokenQuery}`);
        if (!res.ok) {
          const errBody = (await res.json().catch(() => null)) as { error?: string } | null;
          throw new Error(errBody?.error ?? t('loadouts.loadFailedRetry'));
        }
        const body = (await res.json()) as {
          loadout?: {
            name?: string;
            visibility?: string;
            share_token?: string | null;
            description?: string | null;
            builds?: Array<{ slot_type: string; build?: Record<string, unknown> }>;
          };
          is_own?: boolean;
        };
        if (!alive) return;
        const lo = body.loadout;
        if (!lo) {
          setError('Invalid response');
          setEntries([]);
          return;
        }
        setLoadoutName(typeof lo.name === 'string' ? lo.name : 'Loadout');
        setLoadoutDescription(typeof lo.description === 'string' ? lo.description : '');
        setVisibility(typeof lo.visibility === 'string' ? lo.visibility : 'private');
        setIsOwn(body.is_own === true);
        setShareToken(typeof lo.share_token === 'string' ? lo.share_token : null);
        const raw = Array.isArray(lo.builds) ? lo.builds : [];
        const parsed = raw
          .map((row) => {
            const b = row.build;
            if (!b || typeof b !== 'object') return null;
            const stored = parseStoredBuildFromApi(b as Record<string, unknown>);
            if (!stored) return null;
            return { slot_type: String(row.slot_type ?? ''), build: stored };
          })
          .filter((e): e is { slot_type: string; build: StoredBuild } => Boolean(e));
        setEntries(parsed);
      } catch (e) {
        if (!alive) return;
        setError(e instanceof Error ? e.message : t('loadouts.loadFailed'));
        setEntries([]);
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, [loadoutId, shareTokenParam]);

  const lookupRows = equipmentLookup as Record<string, EquipmentLookupRow>;
  const rows = loadoutRows(
    entries.map((entry) => {
      const build = enrichBuildFromCatalog(entry.build, lookupRows);
      const slot = getSlotTypeForBuild(build, lookupRows);
      return {
        build,
        slot_type:
          slot?.startsWith('special_') || slot === 'companion_weapon' ? slot : entry.slot_type,
      };
    }),
  );
  const columns = Math.min(5, Math.max(2, ...rows.map((row) => row.length)));

  return (
    <div className="mx-auto space-y-5" style={{ maxWidth: Math.min(1200, columns * 360 + 80) }}>
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          className="border-glass-border bg-surface-400 text-muted hover:border-glass-border-hover hover:bg-surface-300 hover:text-foreground rounded-ui-lg inline-flex h-9 w-9 items-center justify-center border text-lg transition-[color,background-color,border-color] duration-200"
          onClick={() => navigate(-1)}
          aria-label={t('common.back')}
        >
          <MaterialSymbol name="arrow_back" style={{ fontSize: 22 }} />
        </button>
        <div className="min-w-36 flex-1">
          <h1 className="display-title text-3xl tracking-tight break-words sm:text-4xl">
            {loadoutName || 'Loadout'}
          </h1>
          <p className="mt-1 text-sm">
            {visibility === 'public'
              ? t('loadouts.publicOne')
              : visibility === 'unlisted'
                ? t('visibility.unlisted')
                : t('visibility.private')}{' '}
            · {entries.length} {t('loadouts.buildsSuffix')}
          </p>
        </div>
        {isOwn && visibility === 'unlisted' && shareToken && loadoutId ? (
          <button
            type="button"
            className="btn btn-secondary bg-glass btn-sm"
            onClick={() => {
              const url = `${window.location.origin}${buildLoadoutPath(loadoutId)}?token=${encodeURIComponent(shareToken)}`;
              navigator.clipboard.writeText(url).then(
                () => setLinkCopied(true),
                () => setLinkCopied(false),
              );
            }}
          >
            {linkCopied === null
              ? t('share.copyLink')
              : linkCopied
                ? t('share.linkCopied')
                : t('share.copyFailed')}
          </button>
        ) : null}
        {isOwn ? (
          <Link
            className="btn btn-secondary bg-glass btn-sm"
            to={buildLoadoutPath(loadoutId!) + '/edit'}
          >
            {t('loadouts.manage')}
          </Link>
        ) : null}
      </div>

      {loading ? (
        <LoadoutSkeleton chrome={false} label={t('loadouts.loading')} />
      ) : error ? (
        <div className="glass-shell flex h-48 flex-col items-center justify-center gap-2 p-6">
          <p className="text-danger text-sm">{error}</p>
          <Link className="text-accent text-sm" to={APP_PATHS.myBuilds}>
            {t('loadouts.backToMyBuilds')}
          </Link>
        </div>
      ) : (
        <div className="space-y-4">
          {!rows.length && <p className="glass-shell p-6 text-center">{t('loadouts.noBuilds')}</p>}
          {rows.map((row) => {
            const gap =
              row.length < columns
                ? row.findIndex(
                    ({ slot_type }) =>
                      !['companion', 'companion_weapon', 'beast_claws'].includes(slot_type),
                  )
                : -1;
            return (
              <div
                key={row[0].slot_type}
                className="loadout-gallery"
                style={{ '--columns': columns } as React.CSSProperties}
              >
                {row.map(({ slot_type, build }, index) => (
                  <Fragment key={`${slot_type}:${build.id}`}>
                    {gap > 0 && gap === index && (
                      <span aria-hidden="true" className="hidden min-[1001px]:block" />
                    )}
                    <LoadoutBuildSummaryCard
                      build={build}
                      gallery
                      slotLabel={
                        slot_type.startsWith('special_')
                          ? t('loadouts.exalted')
                          : formatLoadoutSlotTypeLabel(slot_type)
                      }
                      buildHref={
                        buildReadOnlyPath(build.id) +
                        (shareTokenParam && loadoutId
                          ? `&loadout=${encodeURIComponent(loadoutId)}&token=${encodeURIComponent(shareTokenParam)}`
                          : '')
                      }
                      equipmentRow={equipmentLookup[build.equipment_unique_name]}
                    />
                  </Fragment>
                ))}
              </div>
            );
          })}
          {loadoutDescription.trim() ? (
            <div className="glass-shell text-foreground/90 border-dashed px-[var(--pad-field-x)] py-[var(--pad-field-y)] text-sm leading-relaxed break-words whitespace-pre-wrap">
              {linkifyPlainText(loadoutDescription)}
            </div>
          ) : null}
        </div>
      )}
    </div>
  );
}

export function LoadoutBuildSummaryCard({
  build,
  slotLabel,
  buildHref,
  equipmentRow,
  gallery = false,
}: {
  gallery?: boolean;
  build: StoredBuild;
  slotLabel: string;
  buildHref: string;
  equipmentRow?: Record<string, unknown>;
}) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const modTypes = getModTypesForEquipment(build.equipment_type);
  const { data: modCatalog } = useModCatalog(
    modTypes !== NO_MOD_TYPES_FOR_EQUIPMENT
      ? `/api/mods?types=${encodeURIComponent(modTypes)}`
      : null,
  );
  const slots = useMemo(
    () =>
      hydrateSlotsWithModCatalog(
        (Array.isArray(build.slots) ? build.slots : []) as ModSlot[],
        new Map((modCatalog?.items ?? []).map((mod) => [mod.unique_name, mod])),
      ),
    [build.slots, modCatalog],
  );
  const wfLike = isWarframeLike(build.equipment_type);
  const wpnLike = isWeaponLike(build.equipment_type);
  const isCompanion = build.equipment_type === 'companion';

  const warframe = wfLike && equipmentRow ? (equipmentRow as unknown as Warframe) : null;
  const weapon = wpnLike && equipmentRow ? (equipmentRow as unknown as Weapon) : null;

  const { data: shards } = useApi<{ shards: ShardType[] }>(
    build.equipment_type === 'warframe' ? '/api/archon-shards' : null,
  );
  const shardBonuses = useMemo(
    () =>
      build.equipment_type === 'warframe'
        ? extractArchonShardBonuses(build.shardSlots, shards?.shards)
        : {},
    [build.equipment_type, build.shardSlots, shards],
  );

  const wfCalc = useMemo(() => {
    if (!warframe || !slots.length) return null;
    try {
      return calculateWarframeStats(warframe, slots, shardBonuses);
    } catch {
      return null;
    }
  }, [warframe, slots, shardBonuses]);

  const wpnCalc = useMemo(() => {
    if (!weapon || !slots.length) return null;
    try {
      return calculateWeaponDps(weapon, slots, build.valenceBonus ?? null);
    } catch {
      return null;
    }
  }, [weapon, slots, build.valenceBonus]);

  const abilityNames = useMemo(() => {
    if (!warframe?.abilities || isCompanion) return [] as string[];
    try {
      const parsed = JSON.parse(String(warframe.abilities)) as unknown;
      if (!Array.isArray(parsed)) return [];
      return parsed
        .map((a) =>
          a != null && typeof a === 'object' && 'name' in a
            ? String((a as { name?: string }).name)
            : '',
        )
        .filter(Boolean);
    } catch {
      return [];
    }
  }, [warframe, isCompanion]);

  if (gallery) {
    const metric = wfCalc
      ? isCompanion
        ? [t('stats.shield'), wfCalc.shield.modded.toFixed(0)]
        : [t('stats.strength'), wfCalc.abilityStrength.modded.toFixed(0) + '%']
      : wpnCalc
        ? [t('stats.burstDps'), Math.round(wpnCalc.burstDps).toLocaleString()]
        : null;
    return (
      <Link to={buildHref} className="loadout-tile glass-shell group" title={build.name}>
        <div className="loadout-art">
          <span aria-hidden="true" className="loadout-initials">
            {build.equipment_name
              .split(' ')
              .map((word) => word[0])
              .join('')
              .slice(0, 2)}
          </span>
          {build.equipment_image && (
            <img
              key={build.equipment_image}
              alt=""
              src={build.equipment_image}
              onError={(e) => (e.currentTarget.hidden = true)}
            />
          )}
          <span className="text-muted absolute top-3 left-3 text-xs font-medium">{slotLabel}</span>
          {metric && (
            <span className="rounded-ui bg-glass text-muted absolute right-2 bottom-2 px-2 py-1 text-xs">
              {metric[0]} <b className="text-foreground ml-1 tabular-nums">{metric[1]}</b>
            </span>
          )}
        </div>
        <div className="flex items-center justify-between gap-1 px-3 py-3 sm:px-4">
          <div className="min-w-0">
            <h2 className="group-hover:text-accent leading-tight font-semibold break-words">
              {build.equipment_name}
            </h2>
            <p className="text-muted mt-1 truncate text-xs">{build.name}</p>
          </div>
          <MaterialSymbol className="text-muted shrink-0 rotate-180" name="arrow_back" />
        </div>
      </Link>
    );
  }
  return (
    <div className="glass-shell flex flex-col gap-3 p-4">
      <div className="flex items-start gap-3">
        <EquipmentThumb build={build} />
        <div className="min-w-0 flex-1">
          <div className="text-muted mb-0.5 text-[10px] font-semibold tracking-wider uppercase">
            {slotLabel}
          </div>
          <div className="text-foreground truncate text-sm font-semibold">{build.name}</div>
          <div className="text-muted truncate text-xs">{build.equipment_name}</div>
        </div>
      </div>

      {wfCalc && isCompanion ? (
        <dl className="text-muted grid grid-cols-2 gap-x-2 gap-y-1 text-[11px]">
          <dt>{t('stats.health')}</dt>
          <dd className="text-foreground text-right font-medium">
            {wfCalc.health.modded.toFixed(0)}
          </dd>
          <dt>{t('stats.shield')}</dt>
          <dd className="text-foreground text-right font-medium">
            {wfCalc.shield.modded.toFixed(0)}
          </dd>
          <dt>{t('stats.armor')}</dt>
          <dd className="text-foreground text-right font-medium">
            {wfCalc.armor.modded.toFixed(0)}
          </dd>
          <dt>{t('stats.energy')}</dt>
          <dd className="text-foreground text-right font-medium">
            {wfCalc.energy.modded.toFixed(0)}
          </dd>
        </dl>
      ) : null}

      {wfCalc && !isCompanion ? (
        <dl className="text-muted grid grid-cols-2 gap-x-2 gap-y-1 text-[11px]">
          <dt>{t('stats.duration')}</dt>
          <dd className="text-foreground text-right font-medium">
            {wfCalc.abilityDuration.modded.toFixed(0)}%
          </dd>
          <dt>{t('stats.efficiency')}</dt>
          <dd className="text-foreground text-right font-medium">
            {wfCalc.abilityEfficiency.modded.toFixed(0)}%
          </dd>
          <dt>{t('stats.range')}</dt>
          <dd className="text-foreground text-right font-medium">
            {wfCalc.abilityRange.modded.toFixed(0)}%
          </dd>
          <dt>{t('stats.strength')}</dt>
          <dd className="text-foreground text-right font-medium">
            {wfCalc.abilityStrength.modded.toFixed(0)}%
          </dd>
        </dl>
      ) : null}

      {abilityNames.length > 0 ? (
        <div className="text-muted text-[11px]">
          <span className="text-foreground/90 font-semibold">{t('loadouts.abilities')} </span>
          {abilityNames.join(' · ')}
        </div>
      ) : null}

      {wpnCalc ? (
        <dl className="text-muted grid grid-cols-2 gap-x-2 gap-y-1 text-[11px]">
          <dt>{t('stats.burstDps')}</dt>
          <dd className="text-foreground text-right font-medium">{wpnCalc.burstDps.toFixed(0)}</dd>
          <dt>{t('stats.sustainedDps')}</dt>
          <dd className="text-foreground text-right font-medium">
            {wpnCalc.sustainedDps.toFixed(0)}
          </dd>
          <dt>{t('stats.totalDamageModded')}</dt>
          <dd className="text-foreground text-right font-medium">
            {wpnCalc.modded.totalDamage.toFixed(0)}
          </dd>
        </dl>
      ) : null}

      {!wfCalc && !wpnCalc ? (
        <p className="text-muted/70 text-[11px]">
          {t('loadouts.openForBreakdown')}
          {!equipmentRow ? t('loadouts.equipmentStillLoading') : '.'}
        </p>
      ) : null}

      <div className="flex flex-wrap gap-1">
        {slots.map(
          (s) =>
            s.mod && (
              <span key={s.index} className="rounded-ui bg-glass-hover px-2 py-1 text-xs">
                {s.mod.name}
              </span>
            ),
        )}
      </div>
      <button
        type="button"
        className="btn btn-accent btn-sm mt-auto self-start"
        onClick={() => navigate(buildHref)}
      >
        {t('loadouts.openBuild')}
      </button>
    </div>
  );
}
