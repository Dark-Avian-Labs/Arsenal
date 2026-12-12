import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';

// Boots the unified Arsenal host for Playwright with minimal Warframe and WoR catalogs, so every
// mounted app passes its readiness check. Needs the sub-app builds (pnpm build) first.
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dataDir = process.env.ARSENAL_DATA_DIR?.trim();
if (!dataDir) {
  console.error('[arsenal-e2e] ARSENAL_DATA_DIR is required');
  process.exit(1);
}

function seed(file, sql) {
  const target = path.join(dataDir, file);
  if (fs.existsSync(target)) return;
  const db = new DatabaseSync(target);
  try {
    db.exec(sql);
  } finally {
    db.close();
  }
}

fs.mkdirSync(dataDir, { recursive: true });
seed(
  'warframe-catalog.db',
  [
    'CREATE TABLE warframes (unique_name TEXT PRIMARY KEY, name TEXT);',
    'CREATE TABLE weapons (unique_name TEXT PRIMARY KEY, name TEXT);',
    'CREATE TABLE mods (unique_name TEXT PRIMARY KEY, name TEXT);',
  ].join('\n'),
);
seed(
  'wor-catalog.db',
  [
    'CREATE TABLE catalog_meta (id INTEGER PRIMARY KEY, catalog_version INTEGER NOT NULL DEFAULT 1);',
    'INSERT INTO catalog_meta (id, catalog_version) VALUES (1, 1);',
    'CREATE TABLE catalog_heroes (slug TEXT PRIMARY KEY, name TEXT NOT NULL, faction TEXT, class TEXT, rarity TEXT);',
    'CREATE TABLE catalog_artifacts (slug TEXT PRIMARY KEY, name TEXT NOT NULL);',
    'CREATE TABLE catalog_demons (slug TEXT PRIMARY KEY, name TEXT NOT NULL);',
  ].join('\n'),
);

const server = spawn(process.execPath, [path.join(root, 'server', 'index.ts')], {
  cwd: root,
  stdio: 'inherit',
  env: process.env,
});

function shutdown() {
  if (!server.killed) server.kill();
}

server.on('exit', (code) => {
  process.exit(code ?? 1);
});
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
