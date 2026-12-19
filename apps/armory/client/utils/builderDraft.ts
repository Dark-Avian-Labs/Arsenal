import type { ArcaneSlot } from '../components/ModBuilder/ArcaneSlots';
import type { ShardSlotConfig } from '../components/ModBuilder/ArchonShardSlots';
import type { IncarnonSelection } from '../types/incarnon';
import type {
  BuildConfig,
  BuildVisibility,
  EquipmentType,
  ModSlot,
  ValenceBonus,
} from '../types/warframe';

export const BUILDER_DRAFT_STORAGE_KEY = 'armory.builderDraft';

export type BuilderDraft = {
  v: 1;
  routeKey: string;
  currentBuildId?: string;
  equipmentType: EquipmentType;
  equipmentUniqueName: string;
  buildName: string;
  buildDescription: string;
  buildVisibility: BuildVisibility;
  slots: ModSlot[];
  helminthConfig: BuildConfig['helminth'] | undefined;
  incarnonEnabled: boolean;
  incarnonSelections: IncarnonSelection[] | undefined;
  arcaneSlots: ArcaneSlot[];
  shardSlots: ShardSlotConfig[];
  orokinReactor: boolean;
  valenceBonus: ValenceBonus | null;
};

export type DraftStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

function defaultStorage(): DraftStorage | null {
  try {
    return typeof sessionStorage === 'undefined' ? null : sessionStorage;
  } catch {
    return null;
  }
}

function isBuildVisibility(value: unknown): value is BuildVisibility {
  return value === 'public' || value === 'private' || value === 'unlisted';
}

export function parseBuilderDraft(raw: string | null): BuilderDraft | null {
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as Partial<BuilderDraft>;
    if (value.v !== 1) return null;
    if (typeof value.routeKey !== 'string' || value.routeKey.length === 0) return null;
    if (typeof value.equipmentType !== 'string' || typeof value.equipmentUniqueName !== 'string') {
      return null;
    }
    if (typeof value.buildName !== 'string' || typeof value.buildDescription !== 'string') {
      return null;
    }
    if (!isBuildVisibility(value.buildVisibility)) return null;
    if (
      !Array.isArray(value.slots) ||
      !Array.isArray(value.arcaneSlots) ||
      !Array.isArray(value.shardSlots)
    ) {
      return null;
    }
    if (typeof value.incarnonEnabled !== 'boolean' || typeof value.orokinReactor !== 'boolean') {
      return null;
    }
    return {
      v: 1,
      routeKey: value.routeKey,
      currentBuildId: typeof value.currentBuildId === 'string' ? value.currentBuildId : undefined,
      equipmentType: value.equipmentType as EquipmentType,
      equipmentUniqueName: value.equipmentUniqueName,
      buildName: value.buildName,
      buildDescription: value.buildDescription,
      buildVisibility: value.buildVisibility,
      slots: value.slots as ModSlot[],
      helminthConfig: value.helminthConfig,
      incarnonEnabled: value.incarnonEnabled,
      incarnonSelections: Array.isArray(value.incarnonSelections)
        ? (value.incarnonSelections as IncarnonSelection[])
        : undefined,
      arcaneSlots: value.arcaneSlots as ArcaneSlot[],
      shardSlots: value.shardSlots as ShardSlotConfig[],
      orokinReactor: value.orokinReactor,
      valenceBonus:
        value.valenceBonus && typeof value.valenceBonus === 'object'
          ? (value.valenceBonus as ValenceBonus)
          : null,
    };
  } catch {
    return null;
  }
}

export function readBuilderDraft(
  routeKey: string,
  storage: DraftStorage | null = defaultStorage(),
): BuilderDraft | null {
  if (!storage) return null;
  try {
    const draft = parseBuilderDraft(storage.getItem(BUILDER_DRAFT_STORAGE_KEY));
    return draft?.routeKey === routeKey ? draft : null;
  } catch {
    return null;
  }
}

export function writeBuilderDraft(
  draft: BuilderDraft,
  storage: DraftStorage | null = defaultStorage(),
): void {
  if (!storage) return;
  try {
    storage.setItem(BUILDER_DRAFT_STORAGE_KEY, JSON.stringify(draft));
  } catch {
    // Private mode or quota: the in-memory builder is still the source of truth.
  }
}

export function clearBuilderDraft(
  routeKey?: string,
  storage: DraftStorage | null = defaultStorage(),
): void {
  if (!storage) return;
  try {
    if (routeKey) {
      const draft = parseBuilderDraft(storage.getItem(BUILDER_DRAFT_STORAGE_KEY));
      if (draft && draft.routeKey !== routeKey) return;
    }
    storage.removeItem(BUILDER_DRAFT_STORAGE_KEY);
  } catch {
    // Ignore storage failures on clear.
  }
}
