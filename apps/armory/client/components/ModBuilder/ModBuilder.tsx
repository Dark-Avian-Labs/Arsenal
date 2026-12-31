import { Show, SignInButton } from '@clerk/react';
import { MaterialSymbol, Modal, Toast } from '@dark-avian-labs/ui';
import { useAuth } from '@dark-avian-labs/ui';
import { apiFetch } from '@dark-avian-labs/ui';
import {
  isArtifactSlotDisabled,
  isArtifactSlotVisible,
  isWarframeSecondAuraSlotActive,
  hasMeaningfulArtifactSlotOverrides,
  normalizeWarframeArtifactSlotsForLoad,
  warframeExilusArtifactIndex,
} from '@dark-avian-labs/warframe-catalog';
import {
  equipmentExilusArtifactIndex,
  type EquipmentSlotConfigKey,
} from '@dark-avian-labs/warframe-catalog';
import {
  formatSiriusOrionWarframeHeading,
  siriusOrionEquipmentSaveName,
} from '@dark-avian-labs/warframe-catalog';
import { lazy, Suspense, useState, useEffect, useMemo, useCallback, useRef } from 'react';
import {
  Link,
  useParams,
  useNavigate,
  useSearchParams,
  useBlocker,
  type BlockerFunction,
} from 'react-router';

import {
  buildModSlotsAreEquivalent,
  reconcileStoredBuildModSlots,
  type BuildModSlot,
} from '../../../shared/buildSlotLayout.js';
import {
  buildLoadoutPath,
  buildEditPath,
  buildReadOnlyPath,
  userBuildsPath,
} from '../../app/paths';
import { useApi } from '../../hooks/useApi';
import { useBuildFavorites } from '../../hooks/useBuildFavorites';
import { useBuildStorage } from '../../hooks/useBuildStorage';
import { useModCatalog } from '../../hooks/useModCatalog';
import type { IncarnonData, IncarnonSelection } from '../../types/incarnon';
import {
  EQUIPMENT_SLOT_CONFIGS,
  POLARITIES,
  type Mod,
  type ModSlot,
  type Weapon,
  type Warframe,
  type Companion,
  type EquipmentType,
  type BuildConfig,
  type ValenceBonus,
  type Ability,
  type PolarityKey,
  type RivenConfig,
  type RivenWeaponType,
} from '../../types/warframe';
import { getMaxRank } from '../../utils/arcaneUtils';
import { isArmoryAuthPath } from '../../utils/armorySignInPath';
import {
  buildArmoryShardKeyFromPicker,
  persistHelminthForSave,
  persistShardSlotsForSave,
} from '../../utils/buildConfigPersist';
import { clearBuilderDraft, readBuilderDraft, writeBuilderDraft } from '../../utils/builderDraft';
import { getCompanionWeaponSelectionType, isCompanionWeapon } from '../../utils/companionWeapons';
import { calculateTotalCapacity } from '../../utils/drain';
import { getEquipmentModCapacityBase } from '../../utils/equipmentCapacity';
import { getModTypesForEquipment, NO_MOD_TYPES_FOR_EQUIPMENT } from '../../utils/equipmentModTypes';
import { calculateFormaCount, type FormaCount } from '../../utils/formaCounter';
import {
  applyIncarnonUnlockCascade,
  createDefaultIncarnonSelections,
  selectIncarnonPerk,
} from '../../utils/incarnonSelections';
import { parseIncarnonData, weaponHasIncarnon } from '../../utils/incarnonStats';
import {
  catalogKeyForMod,
  hydrateSlotsWithModCatalog,
  slimSlotsForSave,
} from '../../utils/modCatalogHydration';
import { isModLockedOut, isPostureMod } from '../../utils/modFiltering';
import { canPlaceModInSlot, findEmptySlotForMod } from '../../utils/modPlacement';
import {
  createRivenMod,
  getRivenStatsForType,
  getRivenWeaponType,
  isRivenMod,
  RIVEN_PLACEHOLDER_UNIQUE,
} from '../../utils/riven';
import { getEffectiveRivenDisposition } from '../../utils/riven';
import {
  augmentExaltedStanceModForDisplay,
  equipmentHasStanceSlot,
  getRequiredExaltedStanceName,
  matchesSpecialItemType,
  weaponOmitsExilusSlot,
} from '../../utils/specialItems';
import { weaponSupportsValenceBonus } from '../../utils/weaponValence';
import { LazySuspenseFallback } from '../ui/LazySuspenseFallback';
import { BuilderSkeleton } from '../ui/skeletons';
import { AbilityBar } from './AbilityBar';
import { ArcaneSlots, type ArcaneSlot, type Arcane } from './ArcaneSlots';
import { ArchonShardSlots, type ShardSlotConfig, type ShardType } from './ArchonShardSlots';
import { BuildDescriptionPanel } from './BuildDescriptionPanel';
import { BuildLoadoutsPanel } from './BuildLoadoutsPanel';
import { BuildSaveModal } from './BuildSaveModal';
import { CapacityBar } from './CapacityBar';
import { CompactBuildOverview } from './CompactBuildOverview';
import { ElementOutput } from './ElementOutput';
import { useAddToCompare } from './hooks/useAddToCompare';
import { useDocumentPictureInPicture } from './hooks/useDocumentPictureInPicture';
import { useModBuilderState } from './hooks/useModBuilderState';
import { IncarnonUpgradePanel } from './IncarnonUpgradePanel';
import { ModSlotGrid } from './ModSlotGrid';
import { StatsPanel } from './StatsPanel';
import { ValenceBonusPanel, DEFAULT_VALENCE_BONUS } from './ValenceBonusPanel';

const FILTER_PANEL_IDLE_TIMEOUT_MS = 2000;

const FilterPanelLazy = lazy(() =>
  import('./FilterPanel').then((m) => ({ default: m.FilterPanel })),
);

const BuildShareModal = lazy(() =>
  import('../Share/BuildShareModal').then((m) => ({ default: m.BuildShareModal })),
);
const HelminthPickerPanel = lazy(() =>
  import('./HelminthPickerPanel').then((m) => ({ default: m.HelminthPickerPanel })),
);
const ArcanePickerPanel = lazy(() =>
  import('./ArcanePickerPanel').then((m) => ({ default: m.ArcanePickerPanel })),
);
const ShardPickerPanel = lazy(() =>
  import('./ShardPickerPanel').then((m) => ({ default: m.ShardPickerPanel })),
);
const RivenBuilder = lazy(() =>
  import('./RivenBuilder').then((m) => ({ default: m.RivenBuilder })),
);

const IncarnonPickerPanel = lazy(() =>
  import('./IncarnonPickerPanel').then((m) => ({ default: m.IncarnonPickerPanel })),
);

import { useTranslation } from 'react-i18next';

import {
  equipMod,
  applySetPieceDelta,
  applySetRankDelta,
  getAbilityName,
  getEquipmentListUrl,
  getSetName,
  modBuilderPersistFingerprint,
  type Equipment,
} from './modBuilderHelpers';

export function ModBuilder() {
  const { t } = useTranslation();
  const {
    buildId,
    equipmentType: routeEqType,
    equipmentId,
  } = useParams<{
    buildId?: string;
    equipmentType?: string;
    equipmentId?: string;
  }>();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const readOnly = searchParams.get('view') === '1';
  const shareTokenParam = searchParams.get('token');
  const viaLoadoutParam = searchParams.get('loadout');
  const shareTokenQuery = shareTokenParam
    ? `?token=${encodeURIComponent(shareTokenParam)}` +
      (viaLoadoutParam ? `&loadout=${encodeURIComponent(viaLoadoutParam)}` : '')
    : '';
  const compactOverview = searchParams.get('compact') === '1';
  const { saveBuild: storageSave, getBuild, copyBuildFromId } = useBuildStorage();
  const { toggleFavorite, favoriteBusy } = useBuildFavorites();
  const { auth } = useAuth();

  const routeKey = `${buildId ?? ''}|${routeEqType ?? ''}|${equipmentId ?? ''}`;
  const allowNavigationBypassRef = useRef(false);
  const livePersistFingerprintRef = useRef('');
  const draftHandledRouteRef = useRef<string | null>(null);

  const {
    equipmentType,
    setEquipmentType,
    selectedEquipment,
    setSelectedEquipment,
    slots,
    setSlots,
    orokinReactor,
    setOrokinReactor,
    valenceBonus,
    setValenceBonus,
    buildName,
    setBuildName,
    buildDescription,
    setBuildDescription,
    currentBuildId,
    setCurrentBuildId,
    targetEquipmentUniqueName,
    setTargetEquipmentUniqueName,
    helminthConfig,
    setHelminthConfig,
    incarnonEnabled,
    setIncarnonEnabled,
    incarnonSelections,
    setIncarnonSelections,
    activeIncarnonTier,
    setActiveIncarnonTier,
    activeSlotType,
    setActiveSlotType,
    activeSlotIndex,
    setActiveSlotIndex,
    loaded,
    setLoaded,
    equipmentLoadError,
    setEquipmentLoadError,
    canEditBuild,
    setCanEditBuild,
    isBuildOwner,
    setIsBuildOwner,
    isFavorited,
    setIsFavorited,
    buildOwnerUserId,
    setBuildOwnerUserId,
    buildOwnerUsername,
    setBuildOwnerUsername,
    buildVisibility,
    setBuildVisibility,
    buildShareToken,
    setBuildShareToken,
    arcaneSlots,
    setArcaneSlots,
    shardSlots,
    setShardSlots,
    formaMode,
    setFormaMode,
    defaultPolarities,
    setDefaultPolarities,
    rightPanelMode,
    setRightPanelMode,
    mountFilterPanel,
    setMountFilterPanel,
    activeAbilityIndex,
    setActiveAbilityIndex,
    activeArcaneSlot,
    setActiveArcaneSlot,
    activeShardSlot,
    setActiveShardSlot,
    editingRivenSlot,
    setEditingRivenSlot,
    draftRivenSlot,
    setDraftRivenSlot,
    dirtyBaseline,
    setDirtyBaseline,
    dirtyRouteCapturedRef,
    prevRightPanelModeRef,
  } = useModBuilderState(routeKey, buildId, routeEqType);

  useEffect(() => {
    let cancelled = false;
    const kick = () => {
      void import('./FilterPanel').then(() => {
        if (!cancelled) setMountFilterPanel(true);
      });
    };
    let idleId: number | undefined;
    let timeoutId: ReturnType<typeof setTimeout> | undefined;
    if (typeof requestIdleCallback === 'function') {
      idleId = requestIdleCallback(kick, { timeout: FILTER_PANEL_IDLE_TIMEOUT_MS });
    } else {
      timeoutId = setTimeout(kick, 1);
    }
    return () => {
      cancelled = true;
      if (idleId !== undefined) cancelIdleCallback(idleId);
      if (timeoutId !== undefined) clearTimeout(timeoutId);
    };
  }, []);

  useEffect(() => {
    const prev = prevRightPanelModeRef.current;
    prevRightPanelModeRef.current = rightPanelMode;
    if (rightPanelMode === 'mods' && prev !== null && prev !== 'mods') {
      setMountFilterPanel(true);
    }
  }, [rightPanelMode]);

  const apiUrl = getEquipmentListUrl(equipmentType);
  const { data: equipmentData, refetch: refetchEquipmentData } = useApi<{ items: Equipment[] }>(
    apiUrl,
  );

  useEffect(() => {
    refetchEquipmentData();
  }, [routeKey, refetchEquipmentData]);

  const { data: shardData } = useApi<{ shards: ShardType[] }>('/api/archon-shards');
  const shardTypes = shardData?.shards || [];
  const { data: stanceData, loading: stanceListLoading } = useModCatalog('/api/mods?types=STANCE');

  const modCatalogTypes = getModTypesForEquipment(equipmentType);
  const modCatalogUrl =
    modCatalogTypes !== NO_MOD_TYPES_FOR_EQUIPMENT
      ? `/api/mods?types=${encodeURIComponent(modCatalogTypes)}`
      : null;
  const { data: modCatalogData } = useModCatalog(modCatalogUrl);

  const modCatalogByUnique = useMemo(() => {
    const items = modCatalogData?.items;
    if (!items?.length) return new Map<string, Mod>();
    const m = new Map<string, Mod>();
    for (const mod of items) {
      m.set(mod.unique_name, mod);
    }
    return m;
  }, [modCatalogData?.items]);

  const modCatalogByNameAndType = useMemo(() => {
    const items = modCatalogData?.items;
    if (!items?.length) return new Map<string, Mod>();
    const m = new Map<string, Mod>();
    for (const mod of items) {
      m.set(catalogKeyForMod(mod), mod);
      const loose = mod.name ? `${mod.name}|||` : null;
      if (loose && !m.has(loose)) {
        m.set(loose, mod);
      }
    }
    return m;
  }, [modCatalogData?.items]);

  const hydratedSlots = useMemo(() => {
    const hydrated = hydrateSlotsWithModCatalog(slots, modCatalogByUnique, modCatalogByNameAndType);
    if (equipmentType !== 'melee' || !selectedEquipment?.name) {
      return hydrated;
    }
    const exaltedStanceName = getRequiredExaltedStanceName(selectedEquipment.name);
    if (!exaltedStanceName) {
      return hydrated;
    }
    return hydrated.map((slot) => {
      if (slot.type !== 'stance' || !slot.mod) {
        return slot;
      }
      const mod = slot.mod;
      if (mod.name.trim().toLowerCase() !== exaltedStanceName.toLowerCase()) {
        return slot;
      }
      const augmented = augmentExaltedStanceModForDisplay(mod, selectedEquipment.image_path);
      return augmented === mod ? slot : { ...slot, mod: augmented };
    });
  }, [
    slots,
    modCatalogByUnique,
    modCatalogByNameAndType,
    equipmentType,
    selectedEquipment?.name,
    selectedEquipment?.image_path,
  ]);

  const supportsValence = useMemo(
    () =>
      Boolean(
        selectedEquipment &&
        equipmentType !== 'warframe' &&
        weaponSupportsValenceBonus(selectedEquipment as Weapon),
      ),
    [selectedEquipment, equipmentType],
  );

  useEffect(() => {
    if (equipmentType === 'warframe') {
      if (valenceBonus !== null) setValenceBonus(null);
      return;
    }
    if (!selectedEquipment) {
      return;
    }
    if (!weaponSupportsValenceBonus(selectedEquipment as Weapon)) {
      if (valenceBonus !== null) setValenceBonus(null);
      return;
    }
    if (valenceBonus === null) {
      setValenceBonus(DEFAULT_VALENCE_BONUS);
    }
  }, [equipmentType, selectedEquipment, valenceBonus]);

  const effectiveValenceBonus = useMemo(
    () => (supportsValence ? (valenceBonus ?? DEFAULT_VALENCE_BONUS) : null),
    [supportsValence, valenceBonus],
  );

  const viewOwnerUserId =
    buildOwnerUserId ?? (isBuildOwner && auth.status === 'authenticated' ? auth.userId : null);
  const deletedOwnerLabel = '[Deleted User]';
  const viewOwnerUsername =
    buildOwnerUsername &&
    buildOwnerUsername !== deletedOwnerLabel &&
    !buildOwnerUsername.startsWith('user_')
      ? buildOwnerUsername
      : null;

  const incarnonData = useMemo((): IncarnonData | null => {
    if (equipmentType === 'warframe' || !selectedEquipment) return null;
    const weapon = selectedEquipment as Weapon;
    if (!weaponHasIncarnon(weapon)) return null;
    return parseIncarnonData(weapon.incarnon_data);
  }, [equipmentType, selectedEquipment]);

  const hasIncarnon = incarnonData != null;

  livePersistFingerprintRef.current = modBuilderPersistFingerprint({
    buildName,
    buildDescription,
    buildVisibility,
    equipmentType,
    equipmentUniqueName: selectedEquipment?.unique_name ?? '',
    currentBuildId,
    slots,
    helminthConfig,
    incarnonEnabled,
    incarnonSelections,
    arcaneSlots,
    shardSlots,
    orokinReactor,
    valenceBonus: effectiveValenceBonus,
  });

  const isDirty = dirtyBaseline !== null && livePersistFingerprintRef.current !== dirtyBaseline;

  const [toast, setToast] = useState<{
    tone: 'success' | 'error' | 'warning' | 'info';
    message: string;
    id: number;
  } | null>(null);
  const showToast = useCallback(
    (tone: 'success' | 'error' | 'warning' | 'info', message: string) => {
      setToast((previous) => ({ tone, message, id: (previous?.id ?? 0) + 1 }));
    },
    [],
  );
  const warn = useCallback((message: string) => showToast('warning', message), [showToast]);
  const { addToCompare, compareCount, compareFull } = useAddToCompare({
    selectedEquipment:
      selectedEquipment && equipmentType !== 'warframe' ? (selectedEquipment as Weapon) : null,
    equipmentType,
    buildName,
    hydratedSlots,
    effectiveValenceBonus,
    hasIncarnon,
    incarnonEnabled,
    incarnonData,
    incarnonSelections,
  });
  const { openPip: openBuildPip } = useDocumentPictureInPicture(buildName, warn);

  const resolveSpecialItem = useCallback(
    async (targetUniqueName: string): Promise<Equipment | null> => {
      if (
        equipmentType !== 'primary' &&
        equipmentType !== 'secondary' &&
        equipmentType !== 'melee' &&
        equipmentType !== 'beast_claws' &&
        equipmentType !== 'necramech' &&
        equipmentType !== 'archgun' &&
        equipmentType !== 'archmelee'
      ) {
        return null;
      }

      const companionPromise = apiFetch('/api/weapons?type=SentinelWeapons').catch(() => null);
      const response = await apiFetch('/api/weapons?type=SpecialItems');
      if (!response.ok) return null;
      const data = (await response.json()) as { items?: Weapon[] };
      const specialItem = (data.items ?? []).find(
        (item) =>
          item.unique_name === targetUniqueName && matchesSpecialItemType(item.name, equipmentType),
      );
      if (specialItem) return specialItem;

      const companionResponse = await companionPromise;
      if (!companionResponse || !companionResponse.ok) return null;
      const companionData = (await companionResponse.json()) as {
        items?: Weapon[];
      };
      const companionWeapon = (companionData.items ?? []).find(
        (item) =>
          item.unique_name === targetUniqueName &&
          getCompanionWeaponSelectionType(item) === equipmentType,
      );
      return companionWeapon ?? null;
    },
    [equipmentType],
  );

  const warframeDisplayName = useMemo(() => {
    if (!selectedEquipment || equipmentType !== 'warframe') return undefined;
    return formatSiriusOrionWarframeHeading(selectedEquipment as Warframe);
  }, [equipmentType, selectedEquipment]);

  useEffect(() => {
    if (loaded) return undefined;
    let alive = true;

    async function syncBuildMetadataFromApi(targetBuildId: string): Promise<void> {
      const response = await apiFetch(`/api/builds/${targetBuildId}${shareTokenQuery}`);
      if (!response.ok) return;
      const body = (await response.json()) as {
        can_edit?: boolean;
        is_owner?: boolean;
        is_favorited?: boolean;
        owner_user_id?: string;
        owner_username?: string | null;
        build?: { visibility?: string; share_token?: string | null };
      };
      if (!alive) return;
      setCanEditBuild(body.can_edit === true);
      setIsBuildOwner(body.is_owner === true);
      setIsFavorited(body.is_favorited === true);
      setBuildOwnerUserId(
        typeof body.owner_user_id === 'string' && body.owner_user_id.length > 0
          ? body.owner_user_id
          : null,
      );
      setBuildOwnerUsername(typeof body.owner_username === 'string' ? body.owner_username : null);
      const vis = body.build?.visibility;
      if (vis === 'public' || vis === 'private' || vis === 'unlisted') {
        setBuildVisibility(vis);
      }
      setBuildShareToken(body.build?.share_token ?? null);
    }

    async function loadBuildFromApi(targetBuildId: string): Promise<void> {
      const response = await apiFetch(`/api/builds/${targetBuildId}${shareTokenQuery}`);
      if (!response.ok) {
        if (alive) {
          setEquipmentLoadError(t('builder.buildLoadFailed'));
        }
        return;
      }
      const body = (await response.json()) as {
        build?: {
          id: number | string;
          name: string;
          equipment_type: EquipmentType;
          equipment_unique_name: string;
          mod_config?: Partial<BuildConfig>;
          visibility?: string;
          share_token?: string | null;
          description?: string | null;
        };
        can_edit?: boolean;
        is_owner?: boolean;
        is_favorited?: boolean;
        owner_user_id?: string;
        owner_username?: string | null;
      };
      if (!body.build) {
        if (alive) {
          setEquipmentLoadError(t('builder.buildLoadFailed'));
        }
        return;
      }
      const config = (body.build.mod_config ?? {}) as Partial<BuildConfig>;
      if (!alive) return;
      setEquipmentType(body.build.equipment_type);
      setBuildName(typeof config.name === 'string' ? config.name : body.build.name);
      setBuildDescription(typeof body.build.description === 'string' ? body.build.description : '');
      setTargetEquipmentUniqueName(body.build.equipment_unique_name);
      setCurrentBuildId(String(body.build.id));
      setCanEditBuild(body.can_edit === true);
      setIsBuildOwner(body.is_owner === true);
      setIsFavorited(body.is_favorited === true);
      setBuildOwnerUserId(
        typeof body.owner_user_id === 'string' && body.owner_user_id.length > 0
          ? body.owner_user_id
          : null,
      );
      setBuildOwnerUsername(typeof body.owner_username === 'string' ? body.owner_username : null);
      const vis = body.build.visibility;
      setBuildVisibility(vis === 'public' || vis === 'unlisted' ? vis : 'private');
      setBuildShareToken(body.build.share_token ?? null);
      setHelminthConfig(config.helminth);
      setIncarnonEnabled(config.incarnonEnabled === true);
      setIncarnonSelections(
        Array.isArray(config.incarnonSelections)
          ? (config.incarnonSelections as IncarnonSelection[])
          : undefined,
      );
      if (Array.isArray(config.arcaneSlots)) {
        setArcaneSlots(config.arcaneSlots as ArcaneSlot[]);
      }
      if (Array.isArray(config.shardSlots)) {
        setShardSlots(config.shardSlots as ShardSlotConfig[]);
      }
      if (typeof config.orokinReactor === 'boolean') {
        setOrokinReactor(config.orokinReactor);
      }
      if (config.valenceBonus && typeof config.valenceBonus === 'object') {
        setValenceBonus(config.valenceBonus as ValenceBonus);
      } else {
        setValenceBonus(null);
      }
      if (Array.isArray(config.slots)) {
        setSlots(config.slots as ModSlot[]);
      }
      setEquipmentLoadError(null);
    }

    if (buildId) {
      const stored = getBuild(buildId);
      if (stored) {
        setEquipmentType(stored.equipment_type);
        setBuildName(stored.name);
        setBuildDescription(typeof stored.description === 'string' ? stored.description : '');
        setTargetEquipmentUniqueName(stored.equipment_unique_name);
        setCurrentBuildId(stored.id);
        setCanEditBuild(true);
        setIsBuildOwner(true);
        setBuildOwnerUserId(null);
        setBuildOwnerUsername(null);
        setBuildVisibility(stored.visibility ?? 'private');
        setHelminthConfig(stored.helminth);
        setIncarnonEnabled(stored.incarnonEnabled === true);
        setIncarnonSelections(
          Array.isArray(stored.incarnonSelections)
            ? (stored.incarnonSelections as IncarnonSelection[])
            : undefined,
        );
        if (stored.slots?.length) setSlots(stored.slots as ModSlot[]);
        if (stored.arcaneSlots) setArcaneSlots(stored.arcaneSlots as ArcaneSlot[]);
        if (stored.shardSlots) setShardSlots(stored.shardSlots as ShardSlotConfig[]);
        if (stored.orokinReactor !== undefined) setOrokinReactor(stored.orokinReactor);
        if (stored.valenceBonus && typeof stored.valenceBonus === 'object') {
          setValenceBonus(stored.valenceBonus as ValenceBonus);
        } else {
          setValenceBonus(null);
        }
        if (!stored.slots?.length) {
          void loadBuildFromApi(buildId);
        } else {
          void syncBuildMetadataFromApi(buildId);
        }
      } else {
        void loadBuildFromApi(buildId);
      }
    } else if (routeEqType && equipmentId) {
      setEquipmentType(routeEqType as EquipmentType);
    }
    return () => {
      alive = false;
    };
  }, [buildId, routeEqType, equipmentId, getBuild, loaded, shareTokenQuery]);

  const slotsInitKeyRef = useRef<string | null>(null);
  const buildSlotsReconcileKeyRef = useRef<string | null>(null);

  useEffect(() => {
    slotsInitKeyRef.current = null;
    buildSlotsReconcileKeyRef.current = null;
  }, [routeKey]);

  useEffect(() => {
    if (!equipmentData?.items?.length) return undefined;
    let alive = true;

    async function setSpecialItemSelection(targetUniqueName: string): Promise<void> {
      if (selectedEquipment || loaded) return;
      const specialItem = await resolveSpecialItem(targetUniqueName);
      if (!alive) return;
      if (specialItem) {
        setSelectedEquipment(specialItem);
        setLoaded(true);
        setEquipmentLoadError(null);
      }
    }

    function applyCatalogSelection(item: Equipment): void {
      const artifactSlotsChanged =
        loaded &&
        selectedEquipment?.unique_name === item.unique_name &&
        selectedEquipment?.artifact_slots !== item.artifact_slots;
      if (!loaded || selectedEquipment?.unique_name !== item.unique_name || artifactSlotsChanged) {
        if (artifactSlotsChanged && !buildId) {
          slotsInitKeyRef.current = null;
        }
        setSelectedEquipment(item);
        setLoaded(true);
        setEquipmentLoadError(null);
      }
    }

    if (buildId && !loaded) {
      const targetUniqueName =
        targetEquipmentUniqueName ??
        (canEditBuild ? getBuild(buildId)?.equipment_unique_name : null);
      if (targetUniqueName) {
        const item = equipmentData.items.find((i) => i.unique_name === targetUniqueName);
        if (item) {
          applyCatalogSelection(item);
        } else {
          void setSpecialItemSelection(targetUniqueName).catch((error) => {
            const message = error instanceof Error ? error.message : t('builder.specialLoadFailed');
            setEquipmentLoadError(message);
          });
        }
      }
    } else if (equipmentId) {
      const decodedId = decodeURIComponent(equipmentId);
      const item = equipmentData.items.find((i) => i.unique_name === decodedId);
      if (item) {
        applyCatalogSelection(item);
      } else if (!loaded) {
        void setSpecialItemSelection(decodedId).catch((error) => {
          const message = error instanceof Error ? error.message : t('builder.specialLoadFailed');
          setEquipmentLoadError(message);
        });
      }
    }
    return () => {
      alive = false;
    };
  }, [
    equipmentData,
    buildId,
    equipmentId,
    getBuild,
    canEditBuild,
    loaded,
    targetEquipmentUniqueName,
    resolveSpecialItem,
    selectedEquipment,
    setEquipmentLoadError,
  ]);

  const slotsSyncedBuildIdRef = useRef<string | null>(null);
  useEffect(() => {
    if (!loaded || !buildId || !canEditBuild) return;
    if (slotsSyncedBuildIdRef.current === buildId) return;
    const stored = getBuild(buildId);
    if (stored?.slots?.length) {
      slotsSyncedBuildIdRef.current = buildId;
      setSlots(stored.slots);
    }
  }, [loaded, buildId, getBuild, canEditBuild]);

  useEffect(() => {
    if (
      compactOverview ||
      readOnly ||
      !canEditBuild ||
      equipmentLoadError ||
      !loaded ||
      !selectedEquipment
    ) {
      return undefined;
    }
    if (dirtyRouteCapturedRef.current === routeKey) {
      return undefined;
    }
    const timer = window.setTimeout(() => {
      if (dirtyRouteCapturedRef.current === routeKey) return;
      dirtyRouteCapturedRef.current = routeKey;
      setDirtyBaseline(livePersistFingerprintRef.current);
    }, 1);
    return () => window.clearTimeout(timer);
  }, [
    compactOverview,
    readOnly,
    canEditBuild,
    equipmentLoadError,
    loaded,
    selectedEquipment,
    routeKey,
  ]);

  useEffect(() => {
    if (!buildId || !loaded || canEditBuild || readOnly) return;
    const next = new URLSearchParams(searchParams);
    next.set('view', '1');
    navigate(`${buildEditPath(buildId)}?${next.toString()}`, { replace: true });
  }, [buildId, loaded, canEditBuild, readOnly, navigate, searchParams]);

  const shouldBlockNavigation = useCallback<BlockerFunction>(
    ({ currentLocation, nextLocation }) => {
      if (allowNavigationBypassRef.current) {
        allowNavigationBypassRef.current = false;
        return false;
      }
      if (isArmoryAuthPath(nextLocation.pathname)) return false;
      if (!isDirty || readOnly || !canEditBuild || compactOverview) return false;
      return (
        `${currentLocation.pathname}${currentLocation.search}` !==
        `${nextLocation.pathname}${nextLocation.search}`
      );
    },
    [isDirty, readOnly, canEditBuild, compactOverview],
  );

  const navigationBlocker = useBlocker(shouldBlockNavigation);

  useEffect(() => {
    if (!isDirty || readOnly || !canEditBuild || compactOverview) return undefined;
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [isDirty, readOnly, canEditBuild, compactOverview]);

  const equippedMods = useMemo(
    () => hydratedSlots.filter((s) => s.mod).map((s) => s.mod!),
    [hydratedSlots],
  );
  const selectedRequiredExaltedStanceName = useMemo(() => {
    if (equipmentType !== 'melee' || !selectedEquipment?.name) {
      return null;
    }
    return getRequiredExaltedStanceName(selectedEquipment.name);
  }, [equipmentType, selectedEquipment?.name]);
  const autoInstallStanceMod = useMemo(() => {
    if (!selectedEquipment || !selectedRequiredExaltedStanceName) {
      return null;
    }
    const stanceMods = stanceData?.items ?? [];
    const found = stanceMods.find(
      (mod) =>
        (mod.type || '').toUpperCase() === 'STANCE' &&
        !isPostureMod(mod) &&
        mod.name.trim().toLowerCase() === selectedRequiredExaltedStanceName.toLowerCase(),
    );

    if (!found && stanceListLoading) {
      return null;
    }

    const syntheticUniqueName = `/Synthetic/SpecialItems/Stances/${selectedEquipment.name.trim().toLowerCase().replace(/\s+/g, '-')}`;
    const base =
      found ??
      ({
        unique_name: syntheticUniqueName,
        name: selectedRequiredExaltedStanceName,
        type: 'STANCE',
        compat_name: selectedEquipment.name,
        rarity: 'COMMON',
        base_drain: 0,
        fusion_limit: 5,
      } satisfies Mod);
    return augmentExaltedStanceModForDisplay(base, selectedEquipment.image_path);
  }, [selectedEquipment, selectedRequiredExaltedStanceName, stanceData?.items, stanceListLoading]);
  const rivenWeaponType = useMemo<RivenWeaponType | null>(
    () => getRivenWeaponType(equipmentType, selectedEquipment?.name),
    [equipmentType, selectedEquipment?.name],
  );

  useEffect(() => {
    if (!selectedEquipment) {
      slotsInitKeyRef.current = null;
      setDefaultPolarities([]);
      if (!buildId) {
        setSlots([]);
      }
      return;
    }

    const shouldInitializeSlots = !buildId;

    const config = EQUIPMENT_SLOT_CONFIGS[equipmentType] || EQUIPMENT_SLOT_CONFIGS.warframe;
    const companionWeaponSelectionTypes: EquipmentType[] = [
      'primary',
      'secondary',
      'melee',
      'beast_claws',
    ];
    const isSelectedCompanionWeapon =
      companionWeaponSelectionTypes.includes(equipmentType) &&
      isCompanionWeapon(selectedEquipment as Weapon);
    const newSlots: ModSlot[] = [];
    let idx = 0;

    const artifactSlotsRaw: string[] = (() => {
      try {
        const eq = selectedEquipment as Warframe & Weapon & Companion;
        return eq.artifact_slots ? JSON.parse(eq.artifact_slots) : [];
      } catch {
        return [];
      }
    })();
    const artifactSlots =
      equipmentType === 'warframe'
        ? normalizeWarframeArtifactSlotsForLoad(artifactSlotsRaw, config.generalSlots)
        : artifactSlotsRaw;

    const polarityFromAP = (ap: string | undefined): string | undefined => {
      if (!ap || ap === 'AP_UNIVERSAL' || isArtifactSlotDisabled(ap)) return undefined;
      return (POLARITIES as Record<string, string>)[ap as PolarityKey] ? ap : undefined;
    };

    const hasArtifactSlotOverrides = hasMeaningfulArtifactSlotOverrides(artifactSlotsRaw);
    const specialSlotIndex = config.generalSlots;

    if (
      config.hasAura &&
      isArtifactSlotVisible(artifactSlots, specialSlotIndex, hasArtifactSlotOverrides)
    ) {
      const warframe = selectedEquipment as Warframe;
      const pol = hasArtifactSlotOverrides
        ? polarityFromAP(artifactSlots[specialSlotIndex])
        : warframe.aura_polarity || undefined;
      newSlots.push({ index: idx++, type: 'aura', polarity: pol });
    }
    if (
      equipmentType === 'warframe' &&
      isWarframeSecondAuraSlotActive(artifactSlotsRaw, config.generalSlots)
    ) {
      const pol = polarityFromAP(artifactSlots[specialSlotIndex + 1]);
      newSlots.push({ index: idx++, type: 'aura', polarity: pol });
    }
    if (
      equipmentHasStanceSlot(equipmentType, selectedEquipment.name) &&
      isArtifactSlotVisible(artifactSlots, specialSlotIndex, hasArtifactSlotOverrides)
    ) {
      const pol = hasArtifactSlotOverrides
        ? polarityFromAP(artifactSlots[specialSlotIndex])
        : undefined;
      newSlots.push({ index: idx++, type: 'stance', polarity: pol });
    }
    if (
      config.hasPosture &&
      isArtifactSlotVisible(artifactSlots, specialSlotIndex, hasArtifactSlotOverrides)
    ) {
      const pol = hasArtifactSlotOverrides
        ? polarityFromAP(artifactSlots[specialSlotIndex])
        : undefined;
      newSlots.push({ index: idx++, type: 'posture', polarity: pol });
    }

    const legacyGeneralPolarities: (string | undefined)[] = (() => {
      if (hasArtifactSlotOverrides) return [];
      try {
        const wf = selectedEquipment as Warframe;
        const parsed: string[] = wf.polarities ? JSON.parse(wf.polarities) : [];
        return parsed;
      } catch {
        return [];
      }
    })();

    for (let i = 0; i < config.generalSlots; i++) {
      const artifactIndex = config.generalSlots - 1 - i;
      if (hasArtifactSlotOverrides && !isArtifactSlotVisible(artifactSlots, artifactIndex, true)) {
        continue;
      }
      const polarity = hasArtifactSlotOverrides
        ? polarityFromAP(artifactSlots[artifactIndex])
        : legacyGeneralPolarities[i] || undefined;
      newSlots.push({
        index: idx++,
        type: 'general',
        polarity,
      });
    }

    const omitExilus = weaponOmitsExilusSlot(selectedEquipment.name, equipmentType);
    const exilusArtifactIndex =
      equipmentType === 'warframe'
        ? warframeExilusArtifactIndex(artifactSlotsRaw, config.generalSlots)
        : equipmentExilusArtifactIndex(config);
    if (
      config.hasExilus &&
      !isSelectedCompanionWeapon &&
      !omitExilus &&
      isArtifactSlotVisible(artifactSlots, exilusArtifactIndex, hasArtifactSlotOverrides)
    ) {
      const warframe = selectedEquipment as Warframe;
      const pol = hasArtifactSlotOverrides
        ? polarityFromAP(artifactSlots[exilusArtifactIndex])
        : warframe.exilus_polarity || undefined;
      newSlots.push({ index: idx++, type: 'exilus', polarity: pol });
    }

    setDefaultPolarities(newSlots.map((s) => ({ polarity: s.polarity, type: s.type })));
    if (!shouldInitializeSlots) {
      slotsInitKeyRef.current = null;
      return;
    }

    const initKey = `${equipmentType}:${selectedEquipment.unique_name}:${selectedEquipment.artifact_slots ?? ''}`;
    if (slotsInitKeyRef.current === initKey) {
      return;
    }
    slotsInitKeyRef.current = initKey;

    setSlots(newSlots);
    setHelminthConfig(undefined);
    setIncarnonEnabled(false);
    setIncarnonSelections(undefined);
    setActiveIncarnonTier(null);
  }, [selectedEquipment, equipmentType, buildId]);

  useEffect(() => {
    if (!buildId || !loaded || !selectedEquipment) return;

    const equipmentTypeKey = equipmentType as EquipmentSlotConfigKey;
    if (!(equipmentTypeKey in EQUIPMENT_SLOT_CONFIGS)) return;

    const reconcileKey = `${buildId}:${selectedEquipment.unique_name}:${selectedEquipment.artifact_slots ?? ''}:${slots.length}`;
    if (buildSlotsReconcileKeyRef.current === reconcileKey) return;
    if (slots.length === 0) return;

    let artifactSlotsRaw: string[] = [];
    try {
      artifactSlotsRaw = selectedEquipment.artifact_slots
        ? (JSON.parse(selectedEquipment.artifact_slots) as string[])
        : [];
    } catch {
      artifactSlotsRaw = [];
    }

    const companionWeaponSelectionTypes: EquipmentType[] = [
      'primary',
      'secondary',
      'melee',
      'beast_claws',
    ];
    const isSelectedCompanionWeapon =
      companionWeaponSelectionTypes.includes(equipmentType) &&
      isCompanionWeapon(selectedEquipment as Weapon);

    const warframe = equipmentType === 'warframe' ? (selectedEquipment as Warframe) : undefined;

    const reconciled = reconcileStoredBuildModSlots(slots as BuildModSlot[], {
      equipmentType: equipmentTypeKey,
      equipmentName: selectedEquipment.name,
      artifactSlotsRaw,
      exportDefaults: warframe
        ? {
            aura_polarity: warframe.aura_polarity,
            exilus_polarity: warframe.exilus_polarity,
            polarities: warframe.polarities,
          }
        : undefined,
      isCompanionWeaponEquipped: isSelectedCompanionWeapon,
    });

    buildSlotsReconcileKeyRef.current = reconcileKey;
    if (!buildModSlotsAreEquivalent(slots as BuildModSlot[], reconciled)) {
      setSlots(reconciled as ModSlot[]);
    }
  }, [buildId, loaded, selectedEquipment, equipmentType, slots]);

  useEffect(() => {
    if (buildId || equipmentType !== 'melee' || !selectedEquipment?.unique_name) {
      return;
    }
    if (!selectedRequiredExaltedStanceName || !autoInstallStanceMod) {
      return;
    }

    setSlots((prev) => {
      const stanceSlot = prev.find((slot) => slot.type === 'stance');
      if (!stanceSlot) {
        return prev;
      }

      const target = autoInstallStanceMod;

      const modType = (target.type || '').toUpperCase();
      if (
        modType !== 'STANCE' ||
        isPostureMod(target) ||
        target.name.trim().toLowerCase() !== selectedRequiredExaltedStanceName.toLowerCase()
      ) {
        return prev;
      }

      const currentMods = prev
        .filter((slot) => slot.mod && slot.index !== stanceSlot.index)
        .map((slot) => slot.mod!);
      if (isModLockedOut(target, currentMods)) {
        return prev;
      }

      const current = stanceSlot.mod;

      const matchesTarget =
        current &&
        current.unique_name === target.unique_name &&
        (current.image_path ?? '') === (target.image_path ?? '');
      if (matchesTarget) {
        return prev;
      }

      const mayReplaceWithAuto =
        !current || current.unique_name.startsWith('/Synthetic/SpecialItems/Stances/');

      if (current && !mayReplaceWithAuto) {
        return prev;
      }

      const updated = prev.map((slot) =>
        slot.index === stanceSlot.index
          ? {
              ...slot,
              mod: target,
              rank: target.fusion_limit ?? 0,
              setRank: target.set_stats ? 1 : undefined,
            }
          : slot,
      );
      return applySetPieceDelta(prev, updated);
    });
  }, [
    buildId,
    equipmentType,
    selectedEquipment?.unique_name,
    selectedRequiredExaltedStanceName,
    autoInstallStanceMod,
  ]);

  const placementOptions = useMemo(
    () => ({ requiredExaltedStanceName: selectedRequiredExaltedStanceName }),
    [selectedRequiredExaltedStanceName],
  );
  const editor = useRef<HTMLDivElement>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const positionPicker = useCallback((open: boolean) => {
    if (!window.matchMedia('(max-width: 760px)').matches) return;
    setPickerOpen(open);
    // Focus and scroll anchoring follow the picker when it moves between grid rows.
    requestAnimationFrame(() => editor.current?.scrollIntoView({ block: 'start' }));
  }, []);
  const picking =
    pickerOpen && activeSlotIndex !== undefined && !formaMode && rightPanelMode === 'mods';
  const [hoverMod, setHoverMod] = useState<Mod | null>(null);
  const [dragTarget, setDragTarget] = useState<number>();
  const [hoverRank, setHoverRank] = useState<number | null>(null);
  const targetIndex = useCallback(
    (mod: Mod) =>
      activeSlotIndex ??
      findEmptySlotForMod(slots, mod, {
        ...placementOptions,
        activeSlotType,
        isRivenPlaceholder: mod.unique_name === RIVEN_PLACEHOLDER_UNIQUE,
      })?.index,
    [activeSlotIndex, activeSlotType, placementOptions, slots],
  );
  const displaySlots = useMemo(() => {
    if (readOnly || formaMode || rightPanelMode !== 'mods') return hydratedSlots;
    if (hoverMod) {
      const index = dragTarget ?? targetIndex(hoverMod);
      if (index !== undefined) return equipMod(hydratedSlots, index, hoverMod, placementOptions);
    }
    if (hoverRank !== null && activeSlotIndex !== undefined) {
      return hydratedSlots.map((s) =>
        s.index === activeSlotIndex ? { ...s, rank: hoverRank } : s,
      );
    }
    return hydratedSlots;
  }, [
    readOnly,
    formaMode,
    rightPanelMode,
    hydratedSlots,
    hoverMod,
    dragTarget,
    targetIndex,
    placementOptions,
    hoverRank,
    activeSlotIndex,
  ]);
  const previewing = displaySlots !== hydratedSlots;
  useEffect(() => {
    setHoverMod(null);
    setDragTarget(undefined);
    setHoverRank(null);
  }, [activeSlotIndex, rightPanelMode, slots, formaMode]);

  const [searchResetKey, setSearchResetKey] = useState(0);
  const [draftRivenArt, setDraftRivenArt] = useState<string>();
  const handleModDrop = useCallback(
    (slotIndex: number, mod: Mod) => {
      if (readOnly) return;
      setHoverMod(null);
      if (mod.unique_name !== RIVEN_PLACEHOLDER_UNIQUE) {
        setSlots((prev) => equipMod(prev, slotIndex, mod, placementOptions));
        setSearchResetKey((k) => k + 1);
        return;
      }
      const target = slots.find((s) => s.index === slotIndex);
      if (!target || target.type !== 'general') return;
      const existing = slots.find((s) => s.mod && isRivenMod(s.mod));
      if (existing && existing.index !== slotIndex) {
        warn(t('builder.oneRiven'));
        return;
      }
      setDraftRivenSlot(existing ? null : slotIndex);
      setDraftRivenArt(mod.image_path ?? undefined);
      setEditingRivenSlot(slotIndex);
      setSearchResetKey((k) => k + 1);
    },
    [slots, placementOptions, readOnly, t, warn],
  );

  const pickMod = useCallback(
    (mod: Mod) => {
      const index = targetIndex(mod);
      if (index === undefined) return;
      handleModDrop(index, mod);
      positionPicker(false);
    },
    [targetIndex, handleModDrop, positionPicker],
  );

  const handleSetRankChange = useCallback(
    (slotIndex: number, setRank: number) => {
      if (readOnly) return;
      setSlots((prev) => {
        const targetSlot = prev.find((s) => s.index === slotIndex);
        if (!targetSlot) return prev;

        const setName = getSetName(targetSlot);
        if (!setName) {
          return prev.map((s) => (s.index === slotIndex ? { ...s, setRank } : s));
        }

        const currentRank = targetSlot.setRank ?? 1;
        const delta = setRank - currentRank;
        if (delta === 0) return prev;
        return applySetRankDelta(prev, setName, delta, currentRank);
      });
    },
    [readOnly],
  );

  const handleModSwap = useCallback(
    (sourceIndex: number, targetIndex: number) => {
      if (sourceIndex === targetIndex) return;

      setSlots((prev) => {
        const source = prev.find((s) => s.index === sourceIndex);
        const target = prev.find((s) => s.index === targetIndex);
        if (!source || !target || !source.mod) return prev;

        const sourceMod = source.mod;
        const sourceRank = source.rank;
        const sourceSetRank = source.setRank;
        const sourceRivenConfig = source.riven_config;
        const sourceRivenArt = source.riven_art_path;
        const targetMod = target.mod;
        const targetRank = target.rank;
        const targetSetRank = target.setRank;
        const targetRivenConfig = target.riven_config;
        const targetRivenArt = target.riven_art_path;

        if (!canPlaceModInSlot(sourceMod, target.type, placementOptions)) return prev;

        if (targetMod && !canPlaceModInSlot(targetMod, source.type, placementOptions)) return prev;

        const otherMods = prev
          .filter((s) => s.mod && s.index !== sourceIndex && s.index !== targetIndex)
          .map((s) => s.mod!);

        if (isModLockedOut(sourceMod, [...otherMods, ...(targetMod ? [targetMod] : [])]))
          return prev;

        if (targetMod && isModLockedOut(targetMod, [...otherMods, sourceMod])) return prev;

        const swapped = prev.map((s) => {
          if (s.index === targetIndex)
            return {
              ...s,
              mod: sourceMod,
              rank: sourceRank,
              setRank: sourceSetRank,
              riven_config: sourceRivenConfig,
              riven_art_path: sourceRivenArt,
            };
          if (s.index === sourceIndex)
            return {
              ...s,
              mod: targetMod,
              rank: targetRank,
              setRank: targetSetRank,
              riven_config: targetRivenConfig,
              riven_art_path: targetRivenArt,
            };
          return s;
        });
        return applySetPieceDelta(prev, swapped);
      });
    },
    [placementOptions],
  );

  const handleModRemove = useCallback(
    (slotIndex: number) => {
      if (readOnly) return;
      setSlots((prev) => {
        const updated = prev.map((s) =>
          s.index === slotIndex
            ? {
                ...s,
                mod: undefined,
                rank: undefined,
                setRank: undefined,
                riven_config: undefined,
                riven_art_path: undefined,
              }
            : s,
        );
        return applySetPieceDelta(prev, updated);
      });
    },
    [readOnly],
  );

  const handleRankChange = useCallback(
    (slotIndex: number, rank: number) => {
      if (readOnly) return;
      setSlots((prev) => prev.map((s) => (s.index === slotIndex ? { ...s, rank } : s)));
    },
    [readOnly],
  );

  const modCapacityBase = useMemo(
    () => getEquipmentModCapacityBase(equipmentType, selectedEquipment ?? undefined),
    [equipmentType, selectedEquipment],
  );

  const capacity = useMemo(
    () => calculateTotalCapacity(displaySlots, modCapacityBase, orokinReactor),
    [displaySlots, modCapacityBase, orokinReactor],
  );

  const formaCost = useMemo<FormaCount>(
    () =>
      calculateFormaCount(
        defaultPolarities,
        slots.map((s) => ({ polarity: s.polarity, type: s.type })),
        { equipmentType, equipmentName: selectedEquipment?.name },
      ),
    [defaultPolarities, equipmentType, selectedEquipment?.name, slots],
  );

  const handlePolarityChange = useCallback((slotIndex: number, polarity: string | undefined) => {
    setSlots((prev) => prev.map((s) => (s.index === slotIndex ? { ...s, polarity } : s)));
  }, []);

  const handleArcaneSlotClick = useCallback(
    (slotIndex: number) => {
      if (readOnly) return;
      if (activeArcaneSlot === slotIndex && rightPanelMode === 'arcanes') {
        setActiveArcaneSlot(null);
        setRightPanelMode('mods');
      } else {
        setActiveArcaneSlot(slotIndex);
        setActiveShardSlot(null);
        setActiveAbilityIndex(null);
        setActiveSlotIndex(undefined);
        setActiveSlotType(undefined);
        setRightPanelMode('arcanes');
      }
    },
    [activeArcaneSlot, rightPanelMode, readOnly],
  );

  const handleArcaneSelect = useCallback(
    (arcane: Arcane) => {
      if (activeArcaneSlot === null) return;
      setArcaneSlots((prev) => {
        const next = [...prev];
        next[activeArcaneSlot] = { arcane, rank: getMaxRank(arcane) };
        return next;
      });
      setActiveArcaneSlot(null);
      setRightPanelMode('mods');
    },
    [activeArcaneSlot],
  );

  const handleArcaneRemove = useCallback(
    (slotIndex: number) => {
      if (readOnly) return;
      setArcaneSlots((prev) => {
        const next = [...prev];
        next[slotIndex] = { rank: 0 };
        return next;
      });
    },
    [readOnly],
  );

  const handleArcaneRankChange = useCallback(
    (slotIndex: number, rank: number) => {
      if (readOnly) return;
      setArcaneSlots((prev) => {
        const next = [...prev];
        if (next[slotIndex]) {
          next[slotIndex] = { ...next[slotIndex], rank };
        }
        return next;
      });
    },
    [readOnly],
  );

  const handleShardSlotClick = useCallback(
    (slotIndex: number) => {
      if (readOnly) return;
      if (activeShardSlot === slotIndex && rightPanelMode === 'shards') {
        setActiveShardSlot(null);
        setRightPanelMode('mods');
      } else {
        setActiveShardSlot(slotIndex);
        setActiveArcaneSlot(null);
        setActiveAbilityIndex(null);
        setActiveSlotIndex(undefined);
        setActiveSlotType(undefined);
        setRightPanelMode('shards');
      }
    },
    [activeShardSlot, rightPanelMode, readOnly],
  );

  const handleShardSelect = useCallback(
    (shardTypeId: string, buffId: number, tauforged: boolean, buffArmoryKey?: string) => {
      if (activeShardSlot === null) return;
      setShardSlots((prev) => {
        const next = [...prev];
        const armoryKey = buildArmoryShardKeyFromPicker(buffArmoryKey, tauforged);
        next[activeShardSlot] = armoryKey
          ? { armory_shard_key: armoryKey }
          : {
              shard_type_id: shardTypeId,
              buff_id: buffId,
              tauforged,
            };
        return next;
      });
      setActiveShardSlot(null);
      setRightPanelMode('mods');
    },
    [activeShardSlot],
  );

  const handleShardRemove = useCallback(
    (slotIndex: number) => {
      if (readOnly) return;
      setShardSlots((prev) => {
        const next = [...prev];
        next[slotIndex] = { tauforged: false };
        return next;
      });
    },
    [readOnly],
  );

  const handleRivenSave = useCallback(
    (config: RivenConfig) => {
      if (editingRivenSlot === null) return;
      const rank = config.rivenRank ?? 8;
      setSlots((prev) =>
        applySetPieceDelta(
          prev,
          prev.map((slot) => {
            if (slot.index !== editingRivenSlot) return slot;
            const art =
              draftRivenSlot === editingRivenSlot
                ? draftRivenArt
                : (slot.riven_art_path ?? slot.mod?.image_path);
            return {
              ...slot,
              rank,
              setRank: undefined,
              riven_config: config,
              riven_art_path: art,
              mod: createRivenMod(config, art),
            };
          }),
        ),
      );
      setEditingRivenSlot(null);
      setDraftRivenSlot(null);
    },
    [editingRivenSlot, draftRivenArt, draftRivenSlot],
  );

  const handleRivenClose = useCallback(() => {
    setEditingRivenSlot(null);
    setDraftRivenSlot(null);
  }, []);

  const [saveMode, setSaveMode] = useState<'save' | 'copy' | 'save-as-copy' | null>(null);
  const [showShareModal, setShowShareModal] = useState(false);
  const [saveModalName, setSaveModalName] = useState('');
  const [saveError, setSaveError] = useState<string | null>(null);
  const draftWasDirtyRef = useRef(false);

  useEffect(() => {
    draftHandledRouteRef.current = null;
    draftWasDirtyRef.current = false;
  }, [routeKey]);

  useEffect(() => {
    if (readOnly || compactOverview || !loaded || !selectedEquipment) return;
    if (dirtyBaseline === null) return;
    if (draftHandledRouteRef.current === routeKey) return;
    if (!buildId && slotsInitKeyRef.current === null) return;
    draftHandledRouteRef.current = routeKey;
    const draft = readBuilderDraft(routeKey);
    if (!draft) return;
    if (draft.equipmentUniqueName && draft.equipmentUniqueName !== selectedEquipment.unique_name) {
      return;
    }
    setBuildName(draft.buildName);
    setBuildDescription(draft.buildDescription);
    setBuildVisibility(draft.buildVisibility);
    setSlots(draft.slots);
    setHelminthConfig(draft.helminthConfig);
    setIncarnonEnabled(draft.incarnonEnabled);
    setIncarnonSelections(draft.incarnonSelections);
    setArcaneSlots(draft.arcaneSlots);
    setShardSlots(draft.shardSlots);
    setOrokinReactor(draft.orokinReactor);
    setValenceBonus(draft.valenceBonus);
    if (draft.currentBuildId) setCurrentBuildId(draft.currentBuildId);
    showToast('success', t('builder.draftRestored'));
  }, [
    buildId,
    compactOverview,
    dirtyBaseline,
    loaded,
    readOnly,
    routeKey,
    selectedEquipment,
    setArcaneSlots,
    setBuildDescription,
    setBuildName,
    setBuildVisibility,
    setCurrentBuildId,
    setHelminthConfig,
    setIncarnonEnabled,
    setIncarnonSelections,
    setOrokinReactor,
    setShardSlots,
    setSlots,
    setValenceBonus,
    showToast,
    t,
  ]);

  useEffect(() => {
    if (readOnly || compactOverview || !loaded || !selectedEquipment || !canEditBuild) return;
    if (dirtyBaseline === null || draftHandledRouteRef.current !== routeKey) return;
    if (!isDirty) {
      if (draftWasDirtyRef.current) {
        draftWasDirtyRef.current = false;
        clearBuilderDraft(routeKey);
      }
      return;
    }
    draftWasDirtyRef.current = true;
    writeBuilderDraft({
      v: 1,
      routeKey,
      currentBuildId,
      equipmentType,
      equipmentUniqueName: selectedEquipment.unique_name,
      buildName,
      buildDescription,
      buildVisibility,
      slots,
      helminthConfig,
      incarnonEnabled,
      incarnonSelections,
      arcaneSlots,
      shardSlots,
      orokinReactor,
      valenceBonus: effectiveValenceBonus,
    });
  }, [
    arcaneSlots,
    buildDescription,
    buildName,
    buildVisibility,
    compactOverview,
    currentBuildId,
    dirtyBaseline,
    effectiveValenceBonus,
    equipmentType,
    helminthConfig,
    incarnonEnabled,
    incarnonSelections,
    isDirty,
    canEditBuild,
    loaded,
    orokinReactor,
    readOnly,
    routeKey,
    selectedEquipment,
    shardSlots,
    slots,
  ]);
  const openSaveModal = (mode: NonNullable<typeof saveMode>) => {
    if (!selectedEquipment || (mode !== 'save' && !currentBuildId)) return;
    setSaveMode(mode);
    setSaveModalName(
      mode === 'save-as-copy' ? `Copy of ${buildName.trim() || 'Build'}`.slice(0, 255) : buildName,
    );
    setSaveError(null);
  };

  const handleToggleFavorite = async () => {
    if (!currentBuildId || auth.status !== 'authenticated') return;
    const nextFavorited = !isFavorited;
    const ok = await toggleFavorite(currentBuildId, isFavorited);
    if (ok) {
      setIsFavorited(nextFavorited);
      return;
    }
    const message = nextFavorited ? t('favorites.addFailed') : t('favorites.removeFailed');
    console.error(message);
    showToast('error', message);
  };

  const readOnlyActionButtonClass =
    'btn btn-secondary bg-glass flex h-9 w-9 shrink-0 items-center justify-center p-0';
  const readOnlyAdminEditButtonClass =
    'btn btn-danger bg-glass flex h-9 w-9 shrink-0 items-center justify-center p-0';

  const confirmSave = async () => {
    if (!selectedEquipment || !saveMode) return;
    if (saveMode !== 'copy' && (readOnly || !canEditBuild)) return;
    setSaveError(null);
    try {
      const finalName = saveModalName.trim() || buildName;
      if (saveMode === 'copy') {
        if (!currentBuildId) return;
        const newId = await copyBuildFromId(currentBuildId, finalName, shareTokenQuery);
        clearBuilderDraft(routeKey);
        setCurrentBuildId(newId);
        setCanEditBuild(true);
        setSaveMode(null);
        allowNavigationBypassRef.current = true;
        navigate(buildEditPath(newId), { replace: true });
        queueMicrotask(() => {
          if (allowNavigationBypassRef.current) {
            allowNavigationBypassRef.current = false;
          }
        });
        showToast('success', 'Build saved successfully');
        return;
      }

      const warframeForSave = equipmentType === 'warframe' ? (selectedEquipment as Warframe) : null;

      const config: BuildConfig = {
        id: saveMode === 'save' ? currentBuildId : undefined,
        name: finalName,
        equipment_type: equipmentType,
        equipment_unique_name: selectedEquipment.unique_name,
        slots: slimSlotsForSave(slots, modCatalogByUnique),
        helminth: persistHelminthForSave(helminthConfig, warframeForSave),
        incarnonEnabled: hasIncarnon ? incarnonEnabled : undefined,
        incarnonSelections: hasIncarnon ? incarnonSelections : undefined,
        arcaneSlots,
        shardSlots: persistShardSlotsForSave(shardSlots, shardTypes),
        orokinReactor,
        valenceBonus: effectiveValenceBonus ?? undefined,
      };

      const imagePath = selectedEquipment.image_path
        ? `/images${selectedEquipment.image_path}`
        : undefined;

      const saved = await storageSave(
        config,
        siriusOrionEquipmentSaveName(selectedEquipment),
        imagePath,
        buildVisibility,
        buildDescription,
      );
      setBuildName(finalName);
      setBuildVisibility(saved.visibility ?? 'private');
      setBuildShareToken(saved.share_token ?? null);
      setBuildDescription(typeof saved.description === 'string' ? saved.description : '');
      setCurrentBuildId(saved.id);
      setCanEditBuild(true);
      setSaveMode(null);
      clearBuilderDraft(routeKey);
      draftWasDirtyRef.current = false;

      setDirtyBaseline(
        modBuilderPersistFingerprint({
          buildName: finalName,
          buildDescription: typeof saved.description === 'string' ? saved.description : '',
          buildVisibility: saved.visibility ?? 'private',
          equipmentType: saved.equipment_type,
          equipmentUniqueName: saved.equipment_unique_name,
          currentBuildId: saved.id,
          slots,
          helminthConfig,
          incarnonEnabled,
          incarnonSelections,
          arcaneSlots,
          shardSlots,
          orokinReactor,
          valenceBonus: effectiveValenceBonus,
        }),
      );

      const from = searchParams.get('fromLoadout');
      if (!buildId && from && /^\d+$/.test(from)) {
        allowNavigationBypassRef.current = true;
        navigate(
          buildLoadoutPath(from) +
            '/edit?' +
            new URLSearchParams({
              slot: searchParams.get('slot') || equipmentType,
              candidate: saved.id,
            }),
          { replace: true },
        );
        return;
      }
      if (saveMode === 'save-as-copy' && saved.id) {
        allowNavigationBypassRef.current = true;
        navigate(buildEditPath(saved.id), { replace: true });
        queueMicrotask(() => {
          if (allowNavigationBypassRef.current) {
            allowNavigationBypassRef.current = false;
          }
        });
        showToast('success', 'Saved as a new build');
        return;
      }

      showToast('success', 'Build saved successfully');
    } catch (error) {
      const message = error instanceof Error ? error.message : t('builder.saveFailed');
      setSaveError(message);
      showToast('error', message);
    }
  };

  const arcaneSlotCount = equipmentType === 'warframe' ? 2 : 1;
  const selectedWeaponTypes: EquipmentType[] = [
    'primary',
    'secondary',
    'melee',
    'archgun',
    'archmelee',
    'beast_claws',
  ];
  const selectedWeapon =
    selectedEquipment && selectedWeaponTypes.includes(equipmentType)
      ? (selectedEquipment as Weapon)
      : null;
  const rivenDisposition = selectedWeapon ? (getEffectiveRivenDisposition(selectedWeapon) ?? 1) : 1;
  const selectedIsCompanionWeapon = selectedWeapon != null && isCompanionWeapon(selectedWeapon);
  const supportsArcanes =
    !selectedIsCompanionWeapon &&
    equipmentType !== 'companion' &&
    equipmentType !== 'archgun' &&
    equipmentType !== 'archmelee' &&
    equipmentType !== 'archwing' &&
    equipmentType !== 'necramech';
  const selectedEquipmentImagePath = selectedEquipment?.image_path
    ? `/images${selectedEquipment.image_path}`
    : undefined;

  const selectedOmitsExilus = weaponOmitsExilusSlot(selectedEquipment?.name, equipmentType);
  const shouldOmitExilus = selectedIsCompanionWeapon || selectedOmitsExilus;

  useEffect(() => {
    if (!shouldOmitExilus) return;
    setSlots((prev) => {
      if (!prev.some((slot) => slot.type === 'exilus')) {
        return prev;
      }
      return prev
        .filter((slot) => slot.type !== 'exilus')
        .map((slot, index) => ({ ...slot, index }));
    });
  }, [shouldOmitExilus]);

  const hasSelection =
    activeSlotIndex !== undefined ||
    activeArcaneSlot !== null ||
    activeShardSlot !== null ||
    activeAbilityIndex !== null ||
    activeIncarnonTier !== null;

  const handleBackgroundClick = useCallback((e: React.MouseEvent) => {
    const target = e.target as HTMLElement;
    if (
      target.closest(
        '.glass-panel, .mod-builder-side-panel, button, input, [role="button"], [draggable="true"]',
      )
    )
      return;
    setActiveSlotIndex(undefined);
    setActiveSlotType(undefined);
    setActiveArcaneSlot(null);
    setActiveShardSlot(null);
    setActiveAbilityIndex(null);
    setActiveIncarnonTier(null);
    setRightPanelMode('mods');
  }, []);

  const handleIncarnonToggle = useCallback(() => {
    setIncarnonEnabled((prev) => {
      const next = !prev;
      if (next && incarnonData && !incarnonSelections) {
        setIncarnonSelections(createDefaultIncarnonSelections(incarnonData));
      }
      if (!next) {
        setActiveIncarnonTier(null);
        if (rightPanelMode === 'incarnon') {
          setRightPanelMode('mods');
        }
      }
      return next;
    });
  }, [incarnonData, incarnonSelections, rightPanelMode]);

  const handleIncarnonTierClick = useCallback(
    (tier: number) => {
      if (readOnly) return;
      if (activeIncarnonTier === tier && rightPanelMode === 'incarnon') {
        setActiveIncarnonTier(null);
        setRightPanelMode('mods');
        return;
      }
      if (incarnonData && !incarnonSelections) {
        setIncarnonSelections(createDefaultIncarnonSelections(incarnonData));
      }
      setActiveIncarnonTier(tier);
      setActiveSlotIndex(undefined);
      setActiveSlotType(undefined);
      setActiveAbilityIndex(null);
      setActiveArcaneSlot(null);
      setActiveShardSlot(null);
      setRightPanelMode('incarnon');
    },
    [readOnly, activeIncarnonTier, rightPanelMode, incarnonData, incarnonSelections],
  );

  if (compactOverview) {
    if (!equipmentLoadError && (!loaded || !selectedEquipment)) {
      return <BuilderSkeleton label={t('builder.loadingBuild')} />;
    }
    if (equipmentLoadError || !selectedEquipment) {
      return (
        <div className="error-msg px-6 py-10 text-center text-sm">
          {equipmentLoadError ?? t('builder.equipmentLoadFailed')}
        </div>
      );
    }

    return (
      <CompactBuildOverview
        buildName={buildName}
        equipmentName={warframeDisplayName ?? selectedEquipment.name}
        equipmentType={equipmentType}
        slots={hydratedSlots}
        arcaneSlots={arcaneSlots}
        shardSlots={shardSlots}
        shardTypes={shardTypes}
        pipEmbed={searchParams.get('pip') === '1'}
      />
    );
  }

  if (!equipmentLoadError && (!loaded || !selectedEquipment)) {
    return <BuilderSkeleton label={t('builder.loadingBuild')} />;
  }

  return (
    <div
      onDragEnd={() => {
        setHoverMod(null);
        setDragTarget(undefined);
      }}
      className={`mx-auto space-y-5 ${readOnly ? 'max-w-[1200px]' : 'max-w-[2000px]'}`}
      onClick={hasSelection ? handleBackgroundClick : undefined}
    >
      {readOnly && (
        <header className="arsenal-masthead flex flex-wrap items-center justify-between gap-4 py-0">
          <div className="flex min-w-0 flex-auto flex-col gap-1 [text-shadow:0_1px_4px_#22254066]">
            <h1 className="display-title text-[clamp(1.75rem,3vw,2.5rem)] leading-tight tracking-tight [overflow-wrap:anywhere]">
              {buildName}
            </h1>
            <div className="flex flex-wrap items-baseline gap-x-2 text-sm">
              {selectedEquipment && <span>{warframeDisplayName ?? selectedEquipment.name}</span>}
              {viewOwnerUserId != null &&
                (viewOwnerUsername ? (
                  <Link to={userBuildsPath(viewOwnerUsername)} className="hover:underline">
                    {t('builds.by')} {viewOwnerUsername}
                  </Link>
                ) : buildOwnerUsername === deletedOwnerLabel ? (
                  <span>
                    {t('builds.by')} {deletedOwnerLabel}
                  </span>
                ) : null)}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {currentBuildId ? (
              <>
                {canEditBuild ? (
                  <button
                    type="button"
                    className={
                      !isBuildOwner ? readOnlyAdminEditButtonClass : readOnlyActionButtonClass
                    }
                    onClick={() => navigate(buildEditPath(currentBuildId))}
                    title={!isBuildOwner ? t('builder.editAdmin') : t('builder.edit')}
                    aria-label={!isBuildOwner ? t('builder.editAdmin') : t('builder.edit')}
                  >
                    <MaterialSymbol name="edit_document" style={{ fontSize: 22 }} />
                  </button>
                ) : null}
                <button
                  type="button"
                  className={readOnlyActionButtonClass}
                  onClick={() => setShowShareModal(true)}
                  title={t('builder.shareImage')}
                  aria-label={t('builder.shareImage')}
                >
                  <MaterialSymbol name="share" style={{ fontSize: 22 }} />
                </button>
                <Show when="signed-in">
                  <button
                    type="button"
                    className={`${readOnlyActionButtonClass}${isFavorited ? ' text-accent' : ''}`}
                    onClick={() => {
                      void handleToggleFavorite();
                    }}
                    disabled={favoriteBusy}
                    title={isFavorited ? t('favorites.remove') : t('favorites.add')}
                    aria-label={isFavorited ? t('favorites.remove') : t('favorites.add')}
                    aria-pressed={isFavorited}
                  >
                    <MaterialSymbol name="favorite" filled={isFavorited} style={{ fontSize: 22 }} />
                  </button>
                </Show>
                <Show when="signed-out">
                  <SignInButton
                    mode="modal"
                    forceRedirectUrl={`${window.location.pathname}${window.location.search}`}
                  >
                    <button
                      type="button"
                      className={readOnlyActionButtonClass}
                      title={t('favorites.signIn')}
                      aria-label={t('favorites.signIn')}
                    >
                      <MaterialSymbol name="favorite" style={{ fontSize: 22 }} />
                    </button>
                  </SignInButton>
                </Show>
                {!isBuildOwner ? (
                  <button
                    type="button"
                    className="btn btn-accent gap-2"
                    onClick={() => openSaveModal('copy')}
                    title={t('builder.copyBuild')}
                    aria-label={t('builder.copyBuild')}
                  >
                    <MaterialSymbol name="content_copy" style={{ fontSize: 18 }} />
                    {t('builder.copyBuild')}
                  </button>
                ) : null}
              </>
            ) : null}
          </div>
        </header>
      )}
      <div ref={editor} className={readOnly ? 'armory-view' : 'armory-editor'}>
        <div className="editor-stats min-w-0 space-y-3">
          {selectedEquipment && (
            <StatsPanel
              readOnly={readOnly}
              originalSlots={previewing ? hydratedSlots : undefined}
              equipment={selectedEquipment as Warframe | Weapon}
              type={equipmentType}
              displayName={warframeDisplayName}
              slots={displaySlots}
              shardSlots={equipmentType === 'warframe' ? shardSlots : undefined}
              shardTypes={equipmentType === 'warframe' ? shardTypes : undefined}
              valenceBonus={effectiveValenceBonus}
              incarnonEnabled={hasIncarnon ? incarnonEnabled : false}
              incarnonData={incarnonData}
              incarnonSelections={incarnonSelections}
              headerActions={
                <div className="flex items-center gap-2">
                  {!readOnly && (
                    <button
                      type="button"
                      className="btn btn-secondary flex h-9 w-9 shrink-0 items-center justify-center p-0"
                      onClick={() => setShowShareModal(true)}
                      title={t('builder.shareImage')}
                      aria-label={t('builder.shareImage')}
                    >
                      <MaterialSymbol name="share" style={{ fontSize: 22 }} />
                    </button>
                  )}
                  {isBuildOwner &&
                  buildVisibility === 'unlisted' &&
                  buildShareToken &&
                  currentBuildId ? (
                    <button
                      type="button"
                      className="btn btn-secondary flex h-9 w-9 shrink-0 items-center justify-center p-0"
                      onClick={() => {
                        const url = `${window.location.origin}${buildReadOnlyPath(currentBuildId)}&token=${encodeURIComponent(buildShareToken)}`;
                        navigator.clipboard.writeText(url).then(
                          () => showToast('success', 'Share link copied'),
                          () => showToast('error', 'Could not copy the share link'),
                        );
                      }}
                      title={t('share.copyLink')}
                      aria-label={t('share.copyLink')}
                    >
                      <MaterialSymbol name="content_copy" style={{ fontSize: 22 }} />
                    </button>
                  ) : null}
                  <button
                    type="button"
                    className="btn btn-secondary flex h-9 w-9 shrink-0 items-center justify-center p-0"
                    onClick={() => {
                      void openBuildPip();
                    }}
                    title={t('builder.openPip')}
                    aria-label={t('builder.openPip')}
                  >
                    <MaterialSymbol name="picture_in_picture" style={{ fontSize: 22 }} />
                  </button>
                </div>
              }
              abilities={
                equipmentType === 'warframe' ? (
                  <AbilityBar
                    warframe={selectedEquipment as Warframe}
                    helminthConfig={helminthConfig}
                    onHelminthChange={setHelminthConfig}
                    activeAbilityIndex={activeAbilityIndex}
                    readOnly={readOnly}
                    onAbilityClick={(index) => {
                      if (readOnly) return;
                      if (activeAbilityIndex === index && rightPanelMode === 'helminth') {
                        setActiveAbilityIndex(null);
                        setRightPanelMode('mods');
                      } else {
                        setActiveAbilityIndex(index);
                        setActiveArcaneSlot(null);
                        setActiveShardSlot(null);
                        setActiveSlotIndex(undefined);
                        setActiveSlotType(undefined);
                        setRightPanelMode('helminth');
                      }
                    }}
                  />
                ) : undefined
              }
            />
          )}
          {hasIncarnon && incarnonData && (
            <IncarnonUpgradePanel
              incarnonData={incarnonData}
              selections={incarnonSelections ?? createDefaultIncarnonSelections(incarnonData)}
              incarnonEnabled={incarnonEnabled}
              activeTier={activeIncarnonTier}
              onTierClick={handleIncarnonTierClick}
              readOnly={readOnly}
            />
          )}
          {supportsValence && effectiveValenceBonus && (
            <ValenceBonusPanel
              value={effectiveValenceBonus}
              onChange={setValenceBonus}
              readOnly={readOnly}
            />
          )}
          {selectedEquipment && equipmentType !== 'warframe' && (
            <ElementOutput
              weapon={selectedEquipment as Weapon}
              slots={displaySlots}
              valenceBonus={effectiveValenceBonus}
            />
          )}
        </div>

        <div
          className={`flex min-h-0 w-full flex-col gap-4 ${readOnly ? 'view-build min-w-0' : 'editor-build min-w-0'}`}
        >
          {!readOnly && (
            <div className="glass-shell shrink-0 p-4 sm:p-5">
              <div className="build-title-row flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-end gap-x-3 gap-y-1">
                    <span className="display-title text-foreground text-[2rem]">{buildName}</span>
                    {!canEditBuild && (
                      <span className="text-muted/70 text-xs">{t('builder.readOnlyShared')}</span>
                    )}
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {equipmentType !== 'warframe' && (
                    <button
                      className="btn btn-secondary text-sm"
                      onClick={() => {
                        if (!addToCompare()) return;
                        showToast('info', t('compare.added') + ' (' + (compareCount + 1) + '/3)');
                      }}
                      disabled={compareFull}
                      title={compareFull ? t('compare.max') : t('compare.addCurrent')}
                    >
                      {t('compare.title')}
                    </button>
                  )}
                  {canEditBuild ? (
                    <>
                      <Show when="signed-in">
                        {currentBuildId ? (
                          <button
                            type="button"
                            className="btn btn-secondary"
                            onClick={() => openSaveModal('save-as-copy')}
                          >
                            {t('builder.saveAsCopy')}
                          </button>
                        ) : null}
                        <button
                          type="button"
                          className="btn btn-accent"
                          onClick={() => openSaveModal('save')}
                        >
                          {t('builder.saveBuild')}
                        </button>
                      </Show>
                      <Show when="signed-out">
                        <SignInButton
                          mode="modal"
                          forceRedirectUrl={`${window.location.pathname}${window.location.search}`}
                        >
                          <button type="button" className="btn btn-accent">
                            {t('builder.signInToSave')}
                          </button>
                        </SignInButton>
                      </Show>
                    </>
                  ) : null}
                </div>
              </div>
              {currentBuildId && (
                <BuildLoadoutsPanel key={currentBuildId} buildId={currentBuildId} editing />
              )}
            </div>
          )}
          <div
            className={readOnly ? 'view-board glass-shell flex flex-col p-1 sm:p-2' : 'contents'}
          >
            <div className="shrink-0">
              {selectedEquipment ? (
                <ModSlotGrid
                  slots={hydratedSlots}
                  onDrop={handleModDrop}
                  onSwap={handleModSwap}
                  onRemove={handleModRemove}
                  onRankPreview={setHoverRank}
                  onDragTarget={setDragTarget}
                  onRankChange={handleRankChange}
                  onSetRankChange={handleSetRankChange}
                  onEditRiven={(slotIndex) => {
                    if (readOnly) return;
                    const slot = slots.find((s) => s.index === slotIndex);
                    if (!slot?.mod || !isRivenMod(slot.mod)) return;
                    setEditingRivenSlot(slotIndex);
                    setDraftRivenSlot(null);
                  }}
                  activeSlotIndex={readOnly ? undefined : activeSlotIndex}
                  onSlotClick={(slotIndex, slotType) => {
                    if (readOnly) return;
                    if (
                      activeSlotIndex === slotIndex &&
                      (picking || !window.matchMedia('(max-width: 760px)').matches)
                    ) {
                      setActiveSlotType(undefined);
                      setActiveSlotIndex(undefined);
                    } else {
                      setActiveSlotType(slotType);
                      setActiveSlotIndex(slotIndex);
                      positionPicker(true);
                    }
                    setRightPanelMode('mods');
                    setActiveAbilityIndex(null);
                    setActiveArcaneSlot(null);
                    setActiveShardSlot(null);
                    setActiveIncarnonTier(null);
                  }}
                  formaMode={formaMode}
                  onPolarityChange={handlePolarityChange}
                  equipmentType={equipmentType}
                  equipmentName={selectedEquipment.name}
                  readOnly={readOnly}
                />
              ) : (
                <div className="glass-shell empty-state">
                  <h2 className="empty-state__title">{t('builder.preparing')}</h2>
                  <p className="empty-state__body">
                    {equipmentLoadError
                      ? t('builder.equipmentLoadError', { equipmentLoadError })
                      : t('builder.preparingHint')}
                  </p>
                </div>
              )}
            </div>

            <div className={readOnly ? 'order-first' : 'shrink-0'}>
              <CapacityBar
                previewing={previewing}
                capacity={capacity}
                formaCost={formaCost}
                formaMode={formaMode}
                onFormaToggle={readOnly ? undefined : () => setFormaMode((p) => !p)}
                orokinReactor={orokinReactor}
                onOrokinReactorToggle={
                  !readOnly && canEditBuild ? () => setOrokinReactor((p) => !p) : undefined
                }
                incarnonEnabled={incarnonEnabled}
                onIncarnonToggle={
                  !readOnly && canEditBuild && hasIncarnon ? handleIncarnonToggle : undefined
                }
                incarnonAvailable={hasIncarnon}
                buildVisibility={buildVisibility}
                onBuildVisibilityChange={!readOnly && canEditBuild ? setBuildVisibility : undefined}
                readOnly={readOnly}
              />
            </div>

            {selectedEquipment && (supportsArcanes || equipmentType === 'warframe') && (
              <div
                className={
                  readOnly ? 'border-glass-divider mx-3 border-t py-4' : 'glass-shell shrink-0 p-4'
                }
              >
                <div
                  className={`flex flex-wrap items-start justify-between gap-3 overflow-visible ${readOnly ? '' : 'min-h-[136px]'}`}
                >
                  {supportsArcanes && (
                    <div className={readOnly ? 'opacity-95' : undefined}>
                      <ArcaneSlots
                        readOnly={readOnly}
                        slotCount={arcaneSlotCount}
                        slots={arcaneSlots}
                        activeSlot={activeArcaneSlot}
                        onSlotClick={handleArcaneSlotClick}
                        onRankChange={handleArcaneRankChange}
                        onRemove={handleArcaneRemove}
                        onDrop={(slotIndex, arcane) => {
                          setArcaneSlots((prev) => {
                            const next = [...prev];
                            next[slotIndex] = { arcane, rank: getMaxRank(arcane) };
                            return next;
                          });
                        }}
                      />
                    </div>
                  )}
                  {equipmentType === 'warframe' && (
                    <div className={readOnly ? 'opacity-95' : undefined}>
                      <ArchonShardSlots
                        readOnly={readOnly}
                        slots={shardSlots}
                        shards={shardTypes}
                        activeSlot={activeShardSlot}
                        onSlotClick={handleShardSlotClick}
                        onRemove={handleShardRemove}
                      />
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
          {selectedEquipment ? (
            <BuildDescriptionPanel
              value={buildDescription}
              onChange={setBuildDescription}
              readOnly={readOnly}
              className={readOnly ? 'view-notes' : 'editor-notes min-h-0'}
            />
          ) : null}
          {readOnly && buildId ? (
            <BuildLoadoutsPanel key={buildId} buildId={buildId} editing={false} />
          ) : null}
        </div>

        {!readOnly ? (
          <div className={`editor-picker min-w-0 flex-1 ${picking ? 'is-picking' : ''}`}>
            <div className="glass-shell p-4 sm:p-5">
              <div>
                <div className={rightPanelMode !== 'mods' ? 'hidden' : ''}>
                  {mountFilterPanel ? (
                    <Suspense fallback={<LazySuspenseFallback />}>
                      <FilterPanelLazy
                        active={rightPanelMode === 'mods'}
                        searchResetKey={searchResetKey}
                        equipmentType={equipmentType}
                        equipment={selectedEquipment ?? undefined}
                        equippedMods={equippedMods}
                        targetSlotType={activeSlotType}
                        onModRemove={() => {
                          if (activeSlotIndex !== undefined) {
                            handleModRemove(activeSlotIndex);
                          }
                        }}
                        onModSelect={pickMod}
                        onPreview={setHoverMod}
                        onDismiss={() => {
                          setActiveSlotIndex(undefined);
                          setActiveSlotType(undefined);
                          positionPicker(false);
                        }}
                        replacing={hydratedSlots.find((s) => s.index === activeSlotIndex)?.mod}
                      />
                    </Suspense>
                  ) : (
                    <LazySuspenseFallback />
                  )}
                </div>

                {rightPanelMode === 'helminth' && activeAbilityIndex !== null ? (
                  <Suspense fallback={<LazySuspenseFallback />}>
                    <HelminthPickerPanel
                      replacingAbilityName={getAbilityName(
                        selectedEquipment as Warframe,
                        activeAbilityIndex,
                      )}
                      onSelect={(ability: Ability) => {
                        setHelminthConfig({
                          replaced_ability_index: activeAbilityIndex,
                          replacement_ability_unique_name: ability.unique_name,
                        });
                        setActiveAbilityIndex(null);
                        setRightPanelMode('mods');
                      }}
                      onRestore={() => {
                        setHelminthConfig(undefined);
                        setActiveAbilityIndex(null);
                        setRightPanelMode('mods');
                      }}
                      onClose={() => {
                        setActiveAbilityIndex(null);
                        setRightPanelMode('mods');
                      }}
                    />
                  </Suspense>
                ) : null}

                {rightPanelMode === 'incarnon' && activeIncarnonTier !== null && incarnonData ? (
                  <Suspense fallback={<LazySuspenseFallback />}>
                    <IncarnonPickerPanel
                      tier={activeIncarnonTier}
                      incarnonData={incarnonData}
                      onSelectPerk={(perkName) => {
                        setIncarnonSelections((prev) => {
                          const base =
                            prev ??
                            (incarnonData ? createDefaultIncarnonSelections(incarnonData) : []);
                          return selectIncarnonPerk(base, activeIncarnonTier, perkName);
                        });
                        setActiveIncarnonTier(null);
                        setRightPanelMode('mods');
                      }}
                      onTurnOff={() => {
                        setIncarnonSelections((prev) => {
                          const base =
                            prev ??
                            (incarnonData ? createDefaultIncarnonSelections(incarnonData) : []);
                          return applyIncarnonUnlockCascade(base, activeIncarnonTier);
                        });
                        setActiveIncarnonTier(null);
                        setRightPanelMode('mods');
                      }}
                      onClose={() => {
                        setActiveIncarnonTier(null);
                        setRightPanelMode('mods');
                      }}
                    />
                  </Suspense>
                ) : null}

                {rightPanelMode === 'arcanes' && activeArcaneSlot !== null ? (
                  <Suspense fallback={<LazySuspenseFallback />}>
                    <ArcanePickerPanel
                      equipmentType={equipmentType}
                      currentArcaneName={arcaneSlots[activeArcaneSlot]?.arcane?.name}
                      onSelect={handleArcaneSelect}
                      onRemove={() => {
                        handleArcaneRemove(activeArcaneSlot);
                        setActiveArcaneSlot(null);
                        setRightPanelMode('mods');
                      }}
                      onClose={() => {
                        setActiveArcaneSlot(null);
                        setRightPanelMode('mods');
                      }}
                    />
                  </Suspense>
                ) : null}

                {rightPanelMode === 'shards' && activeShardSlot !== null ? (
                  <Suspense fallback={<LazySuspenseFallback />}>
                    <ShardPickerPanel
                      shards={shardTypes}
                      currentSlot={shardSlots[activeShardSlot] || { tauforged: false }}
                      onSelect={handleShardSelect}
                      onRemove={() => {
                        handleShardRemove(activeShardSlot);
                        setActiveShardSlot(null);
                        setRightPanelMode('mods');
                      }}
                      onClose={() => {
                        setActiveShardSlot(null);
                        setRightPanelMode('mods');
                      }}
                    />
                  </Suspense>
                ) : null}
              </div>
            </div>
          </div>
        ) : null}
      </div>

      {navigationBlocker.state === 'blocked' ? (
        <Modal
          open
          onClose={() => navigationBlocker.reset()}
          ariaLabelledBy="unsaved-build-nav-title"
          className="glass-modal-surface max-w-md p-5 shadow-2xl"
        >
          <h3 id="unsaved-build-nav-title" className="text-foreground text-base font-semibold">
            {t('builder.unsavedTitle')}
          </h3>
          <p className="text-muted mt-2 text-sm">{t('builder.unsavedBody')}</p>
          <div className="mt-5 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => navigationBlocker.reset()}
              className="border-glass-border text-muted hover:border-glass-border-hover hover:text-foreground rounded-ui border px-[var(--pad-control-x)] py-[var(--pad-control-sm-y)] text-sm transition-colors"
            >
              {t('builder.stay')}
            </button>
            <button
              type="button"
              onClick={() => {
                clearBuilderDraft(routeKey);
                navigationBlocker.proceed();
              }}
              className="border-danger/50 bg-danger/10 text-danger hover:bg-danger/20 rounded-ui border px-[var(--pad-control-x)] py-[var(--pad-control-sm-y)] text-sm transition-colors"
            >
              {t('builder.leave')}
            </button>
          </div>
        </Modal>
      ) : null}

      <BuildSaveModal
        open={saveMode !== null}
        title={
          saveMode === 'save-as-copy'
            ? t('builder.saveAsCopy')
            : saveMode === 'copy'
              ? t('builder.copyBuildTitle')
              : t('builder.saveBuild')
        }
        confirmLabel={
          saveMode === 'save-as-copy'
            ? t('builder.saveAsCopy')
            : saveMode === 'copy'
              ? t('common.copy')
              : t('common.save')
        }
        hint={saveMode === 'save-as-copy' ? t('builder.saveAsCopyHint') : undefined}
        name={saveModalName}
        error={saveError}
        onNameChange={setSaveModalName}
        onClose={() => setSaveMode(null)}
        onConfirm={() => {
          void confirmSave();
        }}
      />
      {showShareModal && selectedEquipment ? (
        <Suspense fallback={<LazySuspenseFallback />}>
          <BuildShareModal
            open
            onClose={() => setShowShareModal(false)}
            buildName={buildName}
            equipment={selectedEquipment as Warframe | Weapon}
            equipmentName={selectedEquipment.name}
            equipmentType={equipmentType}
            equipmentImagePath={selectedEquipmentImagePath}
            slots={hydratedSlots}
            arcaneSlots={arcaneSlots}
            shardSlots={shardSlots}
            shardTypes={equipmentType === 'warframe' ? shardTypes : []}
            orokinReactor={orokinReactor}
            formaCost={formaCost}
            helminthConfig={equipmentType === 'warframe' ? helminthConfig : undefined}
            incarnonEnabled={hasIncarnon ? incarnonEnabled : false}
            incarnonSelections={hasIncarnon ? incarnonSelections : undefined}
            valenceBonus={effectiveValenceBonus}
          />
        </Suspense>
      ) : null}

      {toast && (
        <Toast
          key={toast.id}
          tone={toast.tone}
          message={toast.message}
          onDismiss={() => setToast(null)}
        />
      )}
      {editingRivenSlot !== null && rivenWeaponType ? (
        <Suspense fallback={<LazySuspenseFallback />}>
          <RivenBuilder
            availableStats={getRivenStatsForType(equipmentType, selectedEquipment?.name)}
            weaponType={rivenWeaponType}
            weaponDisposition={rivenDisposition}
            config={
              draftRivenSlot === editingRivenSlot
                ? undefined
                : slots.find((s) => s.index === editingRivenSlot)?.riven_config
            }
            onSave={handleRivenSave}
            onClose={handleRivenClose}
          />
        </Suspense>
      ) : null}
    </div>
  );
}
