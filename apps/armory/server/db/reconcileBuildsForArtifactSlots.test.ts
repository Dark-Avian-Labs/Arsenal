import { openMemorySqlite, type SqliteDatabase } from '@dark-avian-labs/server-kit';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { reconcileBuildsForArtifactSlotChange } from './reconcileBuildsForArtifactSlots.ts';
import { applyUserSchema } from './userSchema.ts';

const RIFLE = '/Lotus/Weapons/Tenno/Rifle/TestBraton';
const OTHER_RIFLE = '/Lotus/Weapons/Tenno/Rifle/TestSoma';
const OLD_DATE = '2020-01-01 00:00:00';

type Slot = {
  index: number;
  type: string;
  polarity?: string;
  mod?: { unique_name: string; name: string };
  rank?: number;
  setRank?: number;
  riven_config?: unknown;
  riven_art_path?: string;
};

/** Primary weapons have 8 general slots plus an exilus slot at artifact index 8. */
const ALL_UNIVERSAL = Array.from({ length: 9 }, () => 'AP_UNIVERSAL');

function mod(index: number) {
  return { unique_name: '/Lotus/Upgrades/Mods/Rifle/TestMod' + index, name: 'Mod ' + index };
}

function fullRifleSlots(): Slot[] {
  const slots: Slot[] = Array.from({ length: 8 }, (_, index) => ({
    index,
    type: 'general',
    mod: mod(index),
    rank: index,
  }));
  slots.push({
    index: 8,
    type: 'exilus',
    mod: { unique_name: '/Lotus/Upgrades/Mods/Rifle/TestExilus', name: 'Exilus' },
  });
  return slots;
}

function createCatalog(db: SqliteDatabase): void {
  db.exec(`
    CREATE TABLE warframes (
      unique_name TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      aura_polarity TEXT,
      exilus_polarity TEXT,
      polarities TEXT
    );
    CREATE TABLE weapons (
      unique_name TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      product_category TEXT,
      slot INTEGER,
      sentinel INTEGER
    );
    CREATE TABLE companions (unique_name TEXT PRIMARY KEY, name TEXT);
  `);
  const insert = db.prepare(
    'INSERT INTO weapons (unique_name, name, product_category, slot, sentinel) VALUES (?, ?, ?, ?, ?)',
  );
  insert.run(RIFLE, 'Test Braton', 'LongGuns', 1, 0);
  insert.run(OTHER_RIFLE, 'Test Soma', 'LongGuns', 1, 0);
}

describe('reconcileBuildsForArtifactSlotChange', () => {
  let userDb: SqliteDatabase;
  let catalogDb: SqliteDatabase;

  beforeEach(() => {
    userDb = openMemorySqlite();
    applyUserSchema(userDb);
    catalogDb = openMemorySqlite();
    createCatalog(catalogDb);
  });

  afterEach(() => {
    userDb.close();
    catalogDb.close();
  });

  function insertBuild(opts: {
    user?: string;
    equipmentType?: string;
    uniqueName?: string;
    config?: Record<string, unknown>;
    slots?: Slot[];
  }): number {
    const config = opts.config ?? { name: 'Build', slots: opts.slots ?? fullRifleSlots() };
    return Number(
      userDb
        .prepare(
          `INSERT INTO builds (clerk_user_id, name, equipment_type, equipment_unique_name, mod_config, updated_at)
           VALUES (?, 'Build', ?, ?, ?, ?)`,
        )
        .run(
          opts.user ?? 'user_a',
          opts.equipmentType ?? 'primary',
          opts.uniqueName ?? RIFLE,
          JSON.stringify(config),
          OLD_DATE,
        ).lastInsertRowid,
    );
  }

  function readBuild(id: number): {
    config: Record<string, unknown> & { slots: Slot[] };
    raw: string;
    updatedAt: string;
  } {
    const row = userDb.prepare('SELECT mod_config, updated_at FROM builds WHERE id = ?').get(id) as {
      mod_config: string;
      updated_at: string;
    };
    return { config: JSON.parse(row.mod_config), raw: row.mod_config, updatedAt: row.updated_at };
  }

  function reconcile(slots: string[], uniqueName = RIFLE): number {
    return reconcileBuildsForArtifactSlotChange(userDb, catalogDb, 'weapons', uniqueName, slots);
  }

  it('returns 0 and writes nothing when no build uses the equipment', () => {
    const other = insertBuild({ uniqueName: OTHER_RIFLE });
    const before = readBuild(other);
    expect(reconcile(['AP_ATTACK', ...ALL_UNIVERSAL.slice(1)])).toBe(0);
    expect(readBuild(other)).toEqual(before);
  });

  it('leaves a build untouched when the slot layout is unchanged', () => {
    const id = insertBuild({});
    const before = readBuild(id);
    expect(reconcile(ALL_UNIVERSAL)).toBe(0);
    expect(readBuild(id)).toEqual(before);
    expect(before.updatedAt).toBe(OLD_DATE);
  });

  it('applies a new catalog polarity while keeping every mod, rank, and riven in place', () => {
    const slots = fullRifleSlots();
    slots[2] = {
      ...slots[2]!,
      mod: { unique_name: '/Lotus/Upgrades/Mods/Randomized/RifleRiven', name: 'Riven' },
      riven_config: { stats: [{ stat: 'damage', value: 1.5 }] },
      riven_art_path: '/riven/art.png',
      setRank: 3,
    };
    const id = insertBuild({ slots });

    // artifact index 0 maps to the last general slot (display index 7).
    expect(reconcile(['AP_ATTACK', ...ALL_UNIVERSAL.slice(1)])).toBe(1);

    const after = readBuild(id).config.slots;
    expect(after).toHaveLength(9);
    expect(after.map((slot) => slot.type)).toEqual([...Array(8).fill('general'), 'exilus']);
    expect(after.map((slot) => slot.mod?.unique_name)).toEqual(slots.map((slot) => slot.mod?.unique_name));
    expect(after.map((slot) => slot.rank)).toEqual(slots.map((slot) => slot.rank));
    expect(after[7]?.polarity).toBe('AP_ATTACK');
    expect(after.filter((slot) => slot.polarity !== undefined && slot.polarity !== null)).toHaveLength(1);
    expect(after[2]).toMatchObject({
      riven_config: { stats: [{ stat: 'damage', value: 1.5 }] },
      riven_art_path: '/riven/art.png',
      setRank: 3,
    });
    expect(readBuild(id).updatedAt).not.toBe(OLD_DATE);
  });

  it('keeps a polarity the user already set (forma) instead of the catalog default', () => {
    const slots = fullRifleSlots();
    slots[7] = { ...slots[7]!, polarity: 'AP_DEFENSE' };
    const id = insertBuild({ slots });
    expect(reconcile(['AP_ATTACK', ...ALL_UNIVERSAL.slice(1)])).toBe(0);
    expect(readBuild(id).config.slots[7]?.polarity).toBe('AP_DEFENSE');
  });

  it('keeps other mod_config fields when it rewrites slots', () => {
    const id = insertBuild({
      config: {
        name: 'Keep me',
        equipment_type: 'primary',
        arcanes: [{ unique_name: '/Lotus/Arcane/Test' }],
        custom: { nested: true },
        slots: fullRifleSlots(),
      },
    });
    expect(reconcile(['AP_ATTACK', ...ALL_UNIVERSAL.slice(1)])).toBe(1);
    const { config } = readBuild(id);
    expect(config).toMatchObject({
      name: 'Keep me',
      equipment_type: 'primary',
      arcanes: [{ unique_name: '/Lotus/Arcane/Test' }],
      custom: { nested: true },
    });
  });

  it('adds a newly visible exilus slot empty without moving existing general mods', () => {
    const generalOnly = fullRifleSlots().slice(0, 8);
    const id = insertBuild({ slots: generalOnly });
    expect(reconcile(ALL_UNIVERSAL)).toBe(1);
    const after = readBuild(id).config.slots;
    expect(after).toHaveLength(9);
    expect(after.slice(0, 8).map((slot) => slot.mod?.unique_name)).toEqual(
      generalOnly.map((slot) => slot.mod?.unique_name),
    );
    expect(after[8]).toEqual({ index: 8, type: 'exilus' });
  });

  it('when a general slot is disabled, keeps the exilus mod and drops only the surplus general mod', () => {
    const id = insertBuild({});
    const disabled = ['AP_DISABLED', ...ALL_UNIVERSAL.slice(1)];
    expect(reconcile(disabled)).toBe(1);
    const after = readBuild(id).config.slots;
    expect(after.map((slot) => slot.type)).toEqual([...Array(7).fill('general'), 'exilus']);
    expect(after.map((slot) => slot.index)).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
    expect(after.slice(0, 7).map((slot) => slot.mod?.unique_name)).toEqual(
      fullRifleSlots()
        .slice(0, 7)
        .map((slot) => slot.mod?.unique_name),
    );
    expect(after[7]?.mod?.unique_name).toBe('/Lotus/Upgrades/Mods/Rifle/TestExilus');
  });

  it('hides the exilus slot when it is disabled but keeps all general mods', () => {
    const id = insertBuild({});
    expect(reconcile([...ALL_UNIVERSAL.slice(0, 8), 'AP_DISABLED'])).toBe(1);
    const after = readBuild(id).config.slots;
    expect(after).toHaveLength(8);
    expect(after.every((slot) => slot.type === 'general')).toBe(true);
    expect(after.map((slot) => slot.mod?.unique_name)).toEqual(
      fullRifleSlots()
        .slice(0, 8)
        .map((slot) => slot.mod?.unique_name),
    );
  });

  it('updates every build of the equipment across users and skips other equipment and unknown types', () => {
    const a = insertBuild({ user: 'user_a' });
    const b = insertBuild({ user: 'user_b' });
    const other = insertBuild({ user: 'user_a', uniqueName: OTHER_RIFLE });
    const unknownType = insertBuild({ user: 'user_c', equipmentType: 'mystery' });
    const otherBefore = readBuild(other);
    const unknownBefore = readBuild(unknownType);

    expect(reconcile(['AP_ATTACK', ...ALL_UNIVERSAL.slice(1)])).toBe(2);
    expect(readBuild(a).config.slots[7]?.polarity).toBe('AP_ATTACK');
    expect(readBuild(b).config.slots[7]?.polarity).toBe('AP_ATTACK');
    expect(readBuild(other)).toEqual(otherBefore);
    expect(readBuild(unknownType)).toEqual(unknownBefore);
  });

  it('is idempotent: a second run with the same slots changes nothing', () => {
    const a = insertBuild({ user: 'user_a' });
    const b = insertBuild({ user: 'user_b', slots: fullRifleSlots().slice(0, 8) });
    const layout = ['AP_ATTACK', 'AP_DISABLED', ...ALL_UNIVERSAL.slice(2)];
    expect(reconcile(layout)).toBe(2);
    const firstA = readBuild(a);
    const firstB = readBuild(b);
    userDb.prepare('UPDATE builds SET updated_at = ?').run(OLD_DATE);

    expect(reconcile(layout)).toBe(0);
    expect(readBuild(a).raw).toBe(firstA.raw);
    expect(readBuild(b).raw).toBe(firstB.raw);
    expect(readBuild(a).updatedAt).toBe(OLD_DATE);
  });

  it('round-trips: re-enabling a slot restores the layout and keeps the remaining mods', () => {
    const id = insertBuild({});
    reconcile(['AP_DISABLED', ...ALL_UNIVERSAL.slice(1)]);
    expect(reconcile(ALL_UNIVERSAL)).toBe(1);
    const after = readBuild(id).config.slots;
    expect(after.map((slot) => slot.type)).toEqual([...Array(8).fill('general'), 'exilus']);
    expect(after.slice(0, 7).map((slot) => slot.mod?.unique_name)).toEqual(
      fullRifleSlots()
        .slice(0, 7)
        .map((slot) => slot.mod?.unique_name),
    );
    expect(after[7]).toEqual({ index: 7, type: 'general' });
    expect(after[8]?.mod?.unique_name).toBe('/Lotus/Upgrades/Mods/Rifle/TestExilus');
  });

  it('ignores malformed slot entries and does not rewrite a build whose valid slots already match', () => {
    const slots = [
      ...fullRifleSlots(),
      { index: -1, type: 'general', mod: mod(99) },
      { index: 9, type: 'bogus' },
    ] as Slot[];
    const id = insertBuild({ slots });
    const before = readBuild(id);
    expect(reconcile(ALL_UNIVERSAL)).toBe(0);
    expect(readBuild(id)).toEqual(before);
  });

  it('drops malformed slot entries once a real layout change rewrites the build', () => {
    const slots = [
      ...fullRifleSlots(),
      { index: -1, type: 'general', mod: mod(99) },
      { index: 9, type: 'bogus' },
    ] as Slot[];
    const id = insertBuild({ slots });
    expect(reconcile(['AP_ATTACK', ...ALL_UNIVERSAL.slice(1)])).toBe(1);
    const after = readBuild(id).config.slots;
    expect(after.map((slot) => slot.mod?.unique_name)).toEqual(fullRifleSlots().map((slot) => slot.mod?.unique_name));
  });

  it('runs every update in one transaction', () => {
    insertBuild({ user: 'user_a' });
    insertBuild({ user: 'user_b' });
    userDb.exec(`
      CREATE TRIGGER fail_second_update BEFORE UPDATE ON builds
      WHEN NEW.clerk_user_id = 'user_b'
      BEGIN SELECT RAISE(ABORT, 'boom'); END;
    `);
    expect(() => reconcile(['AP_ATTACK', ...ALL_UNIVERSAL.slice(1)])).toThrow(/boom/);
    const rows = userDb.prepare('SELECT updated_at FROM builds').all() as { updated_at: string }[];
    expect(rows.map((row) => row.updated_at)).toEqual([OLD_DATE, OLD_DATE]);
  });
});
