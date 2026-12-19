import { describe, expect, it } from 'vitest';

import { armorySignInPath, isArmoryAuthPath, isArmoryBuilderDraftPath } from './armorySignInPath';
import {
  BUILDER_DRAFT_STORAGE_KEY,
  clearBuilderDraft,
  parseBuilderDraft,
  readBuilderDraft,
  writeBuilderDraft,
  type BuilderDraft,
  type DraftStorage,
} from './builderDraft';

function memoryStorage(initial?: Record<string, string>): DraftStorage {
  const data = new Map(Object.entries(initial ?? {}));
  return {
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => {
      data.set(key, value);
    },
    removeItem: (key) => {
      data.delete(key);
    },
  };
}

const draft: BuilderDraft = {
  v: 1,
  routeKey: '|warframe|/Lotus/Powersuits/Excalibur/Excalibur',
  equipmentType: 'warframe',
  equipmentUniqueName: '/Lotus/Powersuits/Excalibur/Excalibur',
  buildName: 'WIP Excalibur',
  buildDescription: 'still editing',
  buildVisibility: 'private',
  slots: [{ index: 0, type: 'aura' }],
  helminthConfig: undefined,
  incarnonEnabled: false,
  incarnonSelections: undefined,
  arcaneSlots: [{ rank: 0 }, { rank: 0 }],
  shardSlots: [{ tauforged: false }],
  orokinReactor: true,
  valenceBonus: null,
};

describe('builderDraft', () => {
  it('round-trips a draft for the same builder route and ignores another route', () => {
    const storage = memoryStorage();
    writeBuilderDraft(draft, storage);
    expect(readBuilderDraft(draft.routeKey, storage)).toEqual(draft);
    expect(readBuilderDraft('|warframe|/Lotus/Powersuits/Mag/Mag', storage)).toBeNull();
  });

  it('drops malformed drafts and clears only the matching route', () => {
    expect(parseBuilderDraft('{nope')).toBeNull();
    expect(parseBuilderDraft(JSON.stringify({ v: 1, routeKey: 'x' }))).toBeNull();

    const storage = memoryStorage();
    writeBuilderDraft(draft, storage);
    clearBuilderDraft('|other', storage);
    expect(storage.getItem(BUILDER_DRAFT_STORAGE_KEY)).not.toBeNull();
    clearBuilderDraft(draft.routeKey, storage);
    expect(storage.getItem(BUILDER_DRAFT_STORAGE_KEY)).toBeNull();
  });
});

describe('armorySignInPath', () => {
  it('returns to a builder page after sign-in and keeps the default path elsewhere', () => {
    expect(isArmoryBuilderDraftPath('/builder/new/warframe/Excalibur')).toBe(true);
    expect(isArmoryBuilderDraftPath('/builder/42')).toBe(true);
    expect(isArmoryBuilderDraftPath('/builder/builds')).toBe(false);
    expect(isArmoryBuilderDraftPath('/builder/my-builds')).toBe(false);
    expect(armorySignInPath('/builder/builds')).toBe('/sign-in');
    expect(armorySignInPath('/builder/new/warframe/Excalibur', '?compact=1')).toBe(
      '/sign-in?redirect_url=%2Fbuilder%2Fnew%2Fwarframe%2FExcalibur%3Fcompact%3D1',
    );
    expect(isArmoryAuthPath('/sign-in')).toBe(true);
    expect(isArmoryAuthPath('/builder/42')).toBe(false);
  });
});
