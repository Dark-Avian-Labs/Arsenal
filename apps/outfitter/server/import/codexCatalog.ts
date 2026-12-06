import fs from 'node:fs';
import path from 'node:path';

import { SqliteDatabase } from '@dark-avian-labs/server-kit';

import { CODEX_WOR_DB_PATH, CODEX_WOR_IMAGES_DIR, HERO_IMAGES_DIR } from '../config.ts';
import { getAppDb } from '../db/appDb.ts';

type CodexHeroRow = {
  slug: string;
  name: string;
  class: string;
  faction: string;
  faction_secondary: string | null;
  rarity: string;
  star_rating: number;
  is_lord: number;
  portrait_path: string | null;
  base_hp: number | null;
  base_atk: number | null;
  base_def: number | null;
  base_atk_interval: number | null;
  base_rr_auto: number | null;
  base_rr_attack: number | null;
  base_rr_attacked: number | null;
  display_order: number;
  active: number;
};

type CodexArtifactRow = {
  slug: string;
  name: string;
  class: string | null;
  rarity: string;
  star_rating: number;
  exclusive_hero_slug: string | null;
  is_universal: number;
  portrait_path: string | null;
  display_order: number;
  active: number;
};

export type CatalogImportSummary = {
  heroes: number;
  artifacts: number;
  portraitsCopied: number;
  missingStats: number;
};

function isContainedUnder(rootDir: string, relativePath: string): string | null {
  const resolvedRoot = path.resolve(rootDir);
  const resolvedTarget = path.resolve(resolvedRoot, relativePath);
  const rel = path.relative(resolvedRoot, resolvedTarget);
  if (
    !rel ||
    rel === '.' ||
    rel === '..' ||
    rel.startsWith(`..${path.sep}`) ||
    path.isAbsolute(rel)
  ) {
    return null;
  }
  return rel;
}

function relativeFromWorPath(portraitPath: string | null): string | null {
  if (!portraitPath) return null;
  const stripped = portraitPath
    .trim()
    .replace(/^\/wor-images\//, '')
    .replace(/^wor-images\//, '');
  if (!stripped || path.isAbsolute(stripped)) return null;
  const normalized = path.normalize(stripped);
  if (
    !normalized ||
    normalized === '.' ||
    normalized === '..' ||
    normalized.startsWith(`..${path.sep}`) ||
    path.isAbsolute(normalized)
  ) {
    return null;
  }
  const underHero = isContainedUnder(HERO_IMAGES_DIR, normalized);
  const underSource = isContainedUnder(CODEX_WOR_IMAGES_DIR, normalized);
  if (!underHero || !underSource || underHero !== underSource) return null;
  return underHero;
}

function copyIfChanged(fromPath: string, toPath: string): boolean {
  if (!fs.existsSync(fromPath)) return false;
  const fromStat = fs.statSync(fromPath);
  if (fs.existsSync(toPath)) {
    const toStat = fs.statSync(toPath);
    if (toStat.size === fromStat.size && toStat.mtimeMs >= fromStat.mtimeMs) {
      return false;
    }
  }
  fs.mkdirSync(path.dirname(toPath), { recursive: true });
  fs.copyFileSync(fromPath, toPath);
  return true;
}

function tableColumns(source: SqliteDatabase, table: string): Set<string> {
  return new Set(
    (source.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[]).map(
      (column) => column.name,
    ),
  );
}

function readCodexHeroes(source: SqliteDatabase): CodexHeroRow[] {
  const available = tableColumns(source, 'catalog_heroes');
  const wanted = [
    'slug',
    'name',
    'class',
    'faction',
    'faction_secondary',
    'rarity',
    'star_rating',
    'is_lord',
    'portrait_path',
    'base_hp',
    'base_atk',
    'base_def',
    'base_atk_interval',
    'base_rr_auto',
    'base_rr_attack',
    'base_rr_attacked',
    'display_order',
    'active',
  ] as const;
  const selectList = wanted.filter((column) => available.has(column));
  if (!selectList.includes('slug') || !selectList.includes('name')) {
    throw new Error('Codex catalog_heroes is missing slug/name');
  }
  const rows = source
    .prepare(`SELECT ${selectList.join(', ')} FROM catalog_heroes`)
    .all() as Record<string, unknown>[];
  return rows.map((row) => ({
    slug: String(row.slug),
    name: String(row.name),
    class: String(row.class ?? ''),
    faction: String(row.faction ?? ''),
    faction_secondary: (row.faction_secondary as string | null | undefined) ?? null,
    rarity: String(row.rarity ?? ''),
    star_rating: Number(row.star_rating ?? 0),
    is_lord: Number(row.is_lord ?? 0),
    portrait_path: (row.portrait_path as string | null | undefined) ?? null,
    base_hp: (row.base_hp as number | null | undefined) ?? null,
    base_atk: (row.base_atk as number | null | undefined) ?? null,
    base_def: (row.base_def as number | null | undefined) ?? null,
    base_atk_interval: (row.base_atk_interval as number | null | undefined) ?? null,
    base_rr_auto: (row.base_rr_auto as number | null | undefined) ?? null,
    base_rr_attack: (row.base_rr_attack as number | null | undefined) ?? null,
    base_rr_attacked: (row.base_rr_attacked as number | null | undefined) ?? null,
    display_order: Number(row.display_order ?? 0),
    active: Number(row.active ?? 1),
  }));
}

function readCodexArtifacts(source: SqliteDatabase): CodexArtifactRow[] {
  const tables = source
    .prepare(`SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'catalog_artifacts'`)
    .get() as { name: string } | undefined;
  if (!tables) return [];
  const available = tableColumns(source, 'catalog_artifacts');
  const wanted = [
    'slug',
    'name',
    'class',
    'rarity',
    'star_rating',
    'exclusive_hero_slug',
    'is_universal',
    'portrait_path',
    'display_order',
    'active',
  ] as const;
  const selectList = wanted.filter((column) => available.has(column));
  if (!selectList.includes('slug') || !selectList.includes('name')) {
    throw new Error('Codex catalog_artifacts is missing slug/name');
  }
  const rows = source
    .prepare(`SELECT ${selectList.join(', ')} FROM catalog_artifacts`)
    .all() as Record<string, unknown>[];
  return rows.map((row) => ({
    slug: String(row.slug),
    name: String(row.name),
    class: String(row.class ?? '').trim() || null,
    rarity: String(row.rarity ?? ''),
    star_rating: Number(row.star_rating ?? 0),
    exclusive_hero_slug: (row.exclusive_hero_slug as string | null | undefined) ?? null,
    is_universal: Number(row.is_universal ?? 1),
    portrait_path: (row.portrait_path as string | null | undefined) ?? null,
    display_order: Number(row.display_order ?? 0),
    active: Number(row.active ?? 1),
  }));
}

export function importCodexCatalog(): CatalogImportSummary {
  if (!fs.existsSync(CODEX_WOR_DB_PATH)) {
    throw Object.assign(new Error(`Codex WoR database not found at ${CODEX_WOR_DB_PATH}`), {
      status: 503,
    });
  }

  const source = new SqliteDatabase(CODEX_WOR_DB_PATH, { readonly: true, fileMustExist: true });
  source.pragma('busy_timeout = 5000');
  let heroes: CodexHeroRow[] = [];
  let artifacts: CodexArtifactRow[] = [];
  try {
    heroes = readCodexHeroes(source);
    artifacts = readCodexArtifacts(source);
  } finally {
    source.close();
  }

  const db = getAppDb();
  const upsert = db.prepare(`
    INSERT INTO catalog_heroes (
      slug, name, class, faction, faction_secondary, rarity, star_rating, is_lord,
      portrait_path, base_hp, base_atk, base_def, base_atk_interval,
      base_rr_auto, base_rr_attack, base_rr_attacked, display_order, active
    ) VALUES (
      @slug, @name, @class, @faction, @faction_secondary, @rarity, @star_rating, @is_lord,
      @portrait_path, @base_hp, @base_atk, @base_def, @base_atk_interval,
      @base_rr_auto, @base_rr_attack, @base_rr_attacked, @display_order, @active
    )
    ON CONFLICT(slug) DO UPDATE SET
      name = excluded.name,
      class = excluded.class,
      faction = excluded.faction,
      faction_secondary = excluded.faction_secondary,
      rarity = excluded.rarity,
      star_rating = excluded.star_rating,
      is_lord = excluded.is_lord,
      portrait_path = COALESCE(excluded.portrait_path, catalog_heroes.portrait_path),
      base_hp = excluded.base_hp,
      base_atk = excluded.base_atk,
      base_def = excluded.base_def,
      base_atk_interval = excluded.base_atk_interval,
      base_rr_auto = excluded.base_rr_auto,
      base_rr_attack = excluded.base_rr_attack,
      base_rr_attacked = excluded.base_rr_attacked,
      display_order = excluded.display_order,
      active = excluded.active
  `);
  const upsertArtifact = db.prepare(`
    INSERT INTO catalog_artifacts (
      slug, name, class, rarity, star_rating, exclusive_hero_slug, is_universal,
      portrait_path, display_order, active
    ) VALUES (
      @slug, @name, @class, @rarity, @star_rating, @exclusive_hero_slug, @is_universal,
      @portrait_path, @display_order, @active
    )
    ON CONFLICT(slug) DO UPDATE SET
      name = excluded.name,
      class = excluded.class,
      rarity = excluded.rarity,
      star_rating = excluded.star_rating,
      exclusive_hero_slug = excluded.exclusive_hero_slug,
      is_universal = excluded.is_universal,
      portrait_path = COALESCE(excluded.portrait_path, catalog_artifacts.portrait_path),
      display_order = excluded.display_order,
      active = excluded.active
  `);

  let portraitsCopied = 0;
  let missingStats = 0;

  // Copy changed portrait files outside the SQLite write transaction so we never hold a DB lock across disk I/O.
  const heroPortraits = new Map<string, string | null>();
  for (const hero of heroes) {
    const relative = relativeFromWorPath(hero.portrait_path);
    if (relative) {
      if (
        copyIfChanged(
          path.join(CODEX_WOR_IMAGES_DIR, relative),
          path.join(HERO_IMAGES_DIR, relative),
        )
      ) {
        portraitsCopied += 1;
      }
      heroPortraits.set(hero.slug, `/hero-images/${relative.replace(/\\/g, '/')}`);
    } else {
      heroPortraits.set(hero.slug, null);
    }
    if (hero.base_hp == null || hero.base_atk == null) missingStats += 1;
  }

  const artifactPortraits = new Map<string, string | null>();
  for (const artifact of artifacts) {
    const relative = relativeFromWorPath(artifact.portrait_path);
    if (relative) {
      if (
        copyIfChanged(
          path.join(CODEX_WOR_IMAGES_DIR, relative),
          path.join(HERO_IMAGES_DIR, relative),
        )
      ) {
        portraitsCopied += 1;
      }
      artifactPortraits.set(artifact.slug, `/hero-images/${relative.replace(/\\/g, '/')}`);
    } else {
      artifactPortraits.set(artifact.slug, null);
    }
  }

  const transaction = db.transaction(() => {
    for (const hero of heroes) {
      upsert.run({
        slug: hero.slug,
        name: hero.name,
        class: hero.class,
        faction: hero.faction,
        faction_secondary: hero.faction_secondary,
        rarity: hero.rarity,
        star_rating: hero.star_rating,
        is_lord: hero.is_lord,
        portrait_path: heroPortraits.get(hero.slug) ?? null,
        base_hp: hero.base_hp ?? 0,
        base_atk: hero.base_atk ?? 0,
        base_def: hero.base_def ?? 0,
        base_atk_interval: hero.base_atk_interval ?? 1,
        base_rr_auto: hero.base_rr_auto ?? 0,
        base_rr_attack: hero.base_rr_attack ?? 0,
        base_rr_attacked: hero.base_rr_attacked ?? 0,
        display_order: hero.display_order,
        active: hero.active ?? 1,
      });
    }
    for (const artifact of artifacts) {
      upsertArtifact.run({
        slug: artifact.slug,
        name: artifact.name,
        class: artifact.class?.trim() || null,
        rarity: artifact.rarity,
        star_rating: artifact.star_rating,
        exclusive_hero_slug: artifact.exclusive_hero_slug,
        is_universal: artifact.is_universal,
        portrait_path: artifactPortraits.get(artifact.slug) ?? null,
        display_order: artifact.display_order,
        active: artifact.active ?? 1,
      });
    }
  });
  transaction();

  return {
    heroes: heroes.length,
    artifacts: artifacts.length,
    portraitsCopied,
    missingStats,
  };
}
